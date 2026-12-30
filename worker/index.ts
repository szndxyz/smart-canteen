// Smart Canteen — Cloudflare Workers backend.
//
// Same JSON API as the PHP backend (see README section 7), now on Workers:
//   - D1 (SQLite) replaces MySQL            -> database/d1_schema.sql
//   - D1 sessions replace PHP sessions      -> worker/session.ts
//   - Web Crypto PBKDF2 replaces bcrypt     -> worker/password.ts
//   - Range fetch probe + redirect replace curl/avatar bytes -> worker/pictures.ts
//   - Static assets serve the built React SPA (frontend/dist)
//
// Routes handled here: /api/auth/{me,login,register,logout}.php, /api/avatar.php,
// /api/media.php, /api/menu.php, /api/orders/{create,list,status}.php,
// /api/admin/{overview,menu,requests}.php, /api/employee/shops.php.

import {
  ApiError,
  bodyString,
  isoNow,
  isoTime,
  jsonBody,
  jsonResponse,
  randomHex,
  requireMethod,
  round2,
  round3,
} from "./http";
import {
  ORDER_SELECT_SQL,
  fetchOrder,
  hydrateOrders,
  isOrderStatus,
  NEXT_STATUSES,
  type OrderRow,
  type OrderStatus,
} from "./orders";
import { hashPassword, verifyPassword } from "./password";
import {
  loadCachedPicture,
  requireStudentPicture,
  studentPictureUrl,
  usernameIsValid,
} from "./pictures";
import {
  destroySession,
  loadCtx,
  loginSession,
  publicUser,
  requireCsrf,
  requireRole,
  requireUser,
  type Ctx,
  type Role,
  type SessionUser,
} from "./session";
import type { Env } from "./types";

const ROLES: Role[] = ["customer", "employee", "admin"];

export default {
  async fetch(request: Request, env: Env, exec: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (!url.pathname.startsWith("/api/")) {
      const asset = await env.ASSETS.fetch(request);
      const headers = new Headers(asset.headers);
      const path = url.pathname;
      if (
        /^\/assets\/.+[-.][A-Za-z0-9_-]{6,}\.(js|css|woff2?)$/.test(path) ||
        /^\/img\//.test(path) ||
        /^\/fonts\//.test(path)
      ) {
        headers.set("Cache-Control", "public, max-age=31536000, immutable");
      } else if (path === "/" || path.endsWith(".html") || path.endsWith(".webmanifest")) {
        headers.set("Cache-Control", "no-cache");
      } else {
        headers.set("Cache-Control", "public, max-age=86400");
      }
      headers.set("Vary", "Accept-Encoding");
      return new Response(asset.body, {
        status: asset.status,
        statusText: asset.statusText,
        headers,
      });
    }

    let ctx: Ctx | null = null;
    try {
      ctx = await loadCtx(request, env, exec);
      const response = await route(ctx);
      return finalize(ctx, response);
    } catch (error) {
      let response: Response;
      if (error instanceof ApiError) {
        response = jsonResponse(error.status, { error: error.message }, error.headers);
      } else {
        console.error(
          "[smart-canteen]",
          error instanceof Error ? (error.stack ?? error.message) : String(error),
        );
        response = jsonResponse(500, { error: "Unexpected server error. Please try again." });
      }
      return ctx ? finalize(ctx, response) : response;
    }
  },
} satisfies ExportedHandler<Env>;

/** Attach the CSRF token (and session cookie) to every API response. */
function catalogCacheKey(origin: string): Request {
  return new Request(`${origin}/__cache/menu`, { method: "GET" });
}

async function invalidateCatalog(origin: string): Promise<void> {
  try {
    await caches.default.delete(catalogCacheKey(origin));
  } catch {
    /* cache unavailable */
  }
}

function finalize(ctx: Ctx, response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("X-CSRF-Token", ctx.csrf);
  if (ctx.setCookie) headers.append("Set-Cookie", ctx.setCookie);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function route(ctx: Ctx): Promise<Response> {
  switch (ctx.url.pathname) {
    case "/api/auth/me.php":
      return handleMe(ctx);
    case "/api/auth/login.php":
      return handleLogin(ctx);
    case "/api/auth/register.php":
      return handleRegister(ctx);
    case "/api/auth/logout.php":
      return handleLogout(ctx);
    case "/api/avatar.php":
      return handleAvatar(ctx);
    case "/api/media.php":
      return handleMedia(ctx);
    case "/api/menu.php":
      return handleMenu(ctx);
    case "/api/orders/create.php":
      return handleCreateOrder(ctx);
    case "/api/orders/list.php":
      return handleListOrders(ctx);
    case "/api/orders/status.php":
      return handleUpdateStatus(ctx);
    case "/api/admin/overview.php":
      return handleAdminOverview(ctx);
    case "/api/admin/menu.php":
      return handleAdminMenu(ctx);
    case "/api/admin/requests.php":
      return handleAdminRequests(ctx);
    case "/api/employee/shops.php":
      return handleEmployeeShops(ctx);
    default:
      throw new ApiError("Not found.", 404);
  }
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
function handleMe(ctx: Ctx): Response {
  requireMethod(ctx.request, "GET");
  return jsonResponse(200, { user: ctx.user ? publicUser(ctx.user) : null });
}

async function handleLogin(ctx: Ctx): Promise<Response> {
  requireMethod(ctx.request, "POST");
  requireCsrf(ctx);
  const body = await jsonBody(ctx.request);

  const roleRaw = body.role ?? "customer";
  const username = bodyString(body, "username", 1, 50);

  if (typeof roleRaw !== "string" || !(ROLES as string[]).includes(roleRaw)) {
    throw new ApiError("Unknown account role.", 422);
  }
  const role = roleRaw as Role;

  if (role === "customer") {
    // Students sign in with only their school username / student number: the
    // school has no passwords. A real school picture is required, and the
    // canteen account is created on first sign-in.
    if (!usernameIsValid(username)) {
      throw new ApiError("That username is not a real student username.", 401);
    }
    const picture = await requireStudentPicture(ctx.env, ctx.origin, username, 401);
    const user = await ensureCustomerAccount(ctx, username, picture.ext);
    await loginSession(ctx, user);
    return jsonResponse(200, { user: publicUser(user) });
  }

  // Staff (employee / admin) keep username + password.
  const password = body.password;
  if (typeof password !== "string" || password === "") {
    throw new ApiError("Password is required.", 422);
  }

  type StaffRow = { id: number; username: string; password_hash: string; full_name: string };
  const table = role === "admin" ? "admins" : "employees";
  const row = await ctx.env.DB.prepare(
    `SELECT id, username, password_hash, full_name FROM ${table} WHERE username = ? LIMIT 1`,
  )
    .bind(username)
    .first<StaffRow>();

  if (!row) {
    // An employee account request waits for the admin's approval before it
    // can sign in.
    if (role === "employee") {
      const request = await ctx.env.DB.prepare(
        "SELECT status, password_hash FROM employee_requests WHERE username = ? ORDER BY id DESC LIMIT 1",
      )
        .bind(username)
        .first<{ status: string; password_hash: string }>();
      if (request && (await verifyPassword(password, String(request.password_hash)))) {
        if (request.status === "pending") {
          throw new ApiError("Your account request is waiting for admin approval.", 403);
        }
        if (request.status === "rejected") {
          throw new ApiError("Your account request was rejected by the admin.", 403);
        }
      }
    }
    throw new ApiError("Invalid username or password.", 401);
  }
  if (!(await verifyPassword(password, String(row.password_hash)))) {
    throw new ApiError("Invalid username or password.", 401);
  }

  const user: SessionUser = {
    id: Number(row.id),
    role,
    username: String(row.username),
    name: String(row.full_name ?? ""),
  };
  await loginSession(ctx, user);
  return jsonResponse(200, { user: publicUser(user) });
}

/**
 * Find the student's canteen account, or create it on first sign-in. The
 * school has no passwords, so customer rows carry an empty password_hash.
 */
async function ensureCustomerAccount(
  ctx: Ctx,
  username: string,
  pictureExt: string,
): Promise<SessionUser> {
  type CustomerRow = { id: number; username: string };
  const existing = await ctx.env.DB.prepare(
    "SELECT id, username FROM customers WHERE username = ? LIMIT 1",
  )
    .bind(username)
    .first<CustomerRow>();

  if (existing) {
    // Remember which extension the school host served for /api/avatar.php.
    await ctx.env.DB.prepare("UPDATE customers SET picture_ext = ? WHERE id = ?")
      .bind(pictureExt, Number(existing.id))
      .run();
    return {
      id: Number(existing.id),
      role: "customer",
      username: String(existing.username),
      name: String(existing.username),
    };
  }

  try {
    const result = await ctx.env.DB.prepare(
      "INSERT INTO customers (username, password_hash, picture_ext, created_at) VALUES (?, '', ?, ?)",
    )
      .bind(username, pictureExt, isoNow())
      .run();
    return {
      id: Number(result.meta.last_row_id),
      role: "customer",
      username,
      name: username,
    };
  } catch (error) {
    if (!String(error).includes("UNIQUE")) throw error;
    const again = await ctx.env.DB.prepare(
      "SELECT id, username FROM customers WHERE username = ? LIMIT 1",
    )
      .bind(username)
      .first<CustomerRow>();
    if (!again) throw error;
    return {
      id: Number(again.id),
      role: "customer",
      username: String(again.username),
      name: String(again.username),
    };
  }
}

async function handleRegister(ctx: Ctx): Promise<Response> {
  requireMethod(ctx.request, "POST");
  requireCsrf(ctx);
  const body = await jsonBody(ctx.request);

  // Employees request an account; an admin must approve it first.
  if (body.role === "employee") {
    return registerEmployee(ctx, body);
  }

  // Customers have only a school username / student number: no password.
  const username = bodyString(body, "username", 3, 50);

  if (!usernameIsValid(username)) {
    throw new ApiError(
      "Username must be 3–50 characters using letters, numbers, dots, underscores or hyphens.",
      422,
    );
  }

  // Check the school picture first: no picture -> username is not real.
  const picture = await requireStudentPicture(ctx.env, ctx.origin, username, 422);

  const existing = await ctx.env.DB.prepare(
    "SELECT id FROM customers WHERE username = ? LIMIT 1",
  )
    .bind(username)
    .first<{ id: number }>();
  if (existing) {
    throw new ApiError("That username already has a canteen account. Sign in instead.", 409);
  }

  let id: number;
  try {
    const result = await ctx.env.DB.prepare(
      "INSERT INTO customers (username, password_hash, picture_ext, created_at) VALUES (?, '', ?, ?)",
    )
      .bind(username, picture.ext, isoNow())
      .run();
    id = Number(result.meta.last_row_id);
  } catch (error) {
    if (String(error).includes("UNIQUE")) {
      throw new ApiError("That username already has a canteen account. Sign in instead.", 409);
    }
    throw error;
  }

  const user: SessionUser = { id, role: "customer", username, name: username };
  await loginSession(ctx, user);
  return jsonResponse(201, { user: publicUser(user) });
}

async function registerEmployee(ctx: Ctx, body: Record<string, unknown>): Promise<Response> {
  const rawUsername = body.username;
  const username = typeof rawUsername === "string" ? rawUsername.trim() : "";
  if (!username || username.includes("..") || !usernameIsValid(username)) {
    throw new ApiError(
      "Username must be 3–50 characters using letters, numbers, dots, underscores or hyphens.",
      422,
    );
  }
  const rawName = body.fullName;
  const fullName = typeof rawName === "string" ? rawName.trim() : "";
  if ([...fullName].length < 2 || [...fullName].length > 100) {
    throw new ApiError("Full name must be 2–100 characters.", 422);
  }
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < 8 || password.length > 72) {
    throw new ApiError("Password must be 8–72 characters.", 422);
  }

  const db = ctx.env.DB;
  const [employee, admin, request] = await Promise.all([
    db.prepare("SELECT id FROM employees WHERE username = ? LIMIT 1").bind(username).first(),
    db.prepare("SELECT id FROM admins WHERE username = ? LIMIT 1").bind(username).first(),
    db
      .prepare(
        "SELECT id, status FROM employee_requests WHERE username = ? AND status IN ('pending','approved') ORDER BY id DESC LIMIT 1",
      )
      .bind(username)
      .first<{ id: number; status: string }>(),
  ]);
  if (employee || admin) {
    throw new ApiError("That username is already taken.", 409);
  }
  if (request) {
    throw new ApiError(
      request.status === "pending"
        ? "A request for that username is already waiting for approval."
        : "That username is already in use.",
      409,
    );
  }

  const passwordHash = await hashPassword(password);
  const now = isoNow();
  const result = await db
    .prepare(
      "INSERT INTO employee_requests (username, full_name, password_hash, status, created_at) VALUES (?, ?, ?, 'pending', ?)",
    )
    .bind(username, fullName, passwordHash, now)
    .run();
  return jsonResponse(201, {
    request: {
      id: Number(result.meta.last_row_id),
      username,
      name: fullName,
      status: "pending",
      createdAt: now,
      reviewedAt: null,
    },
  });
}

async function handleLogout(ctx: Ctx): Promise<Response> {
  requireMethod(ctx.request, "POST");
  requireCsrf(ctx);
  await destroySession(ctx);
  return jsonResponse(200, { ok: true });
}

// ---------------------------------------------------------------------------
// Student picture
// ---------------------------------------------------------------------------
async function handleAvatar(ctx: Ctx): Promise<Response> {
  requireMethod(ctx.request, "GET");

  const username = ctx.url.searchParams.get("username") ?? "";
  if (!usernameIsValid(username)) {
    throw new ApiError("Picture not found.", 404);
  }

  const row = await ctx.env.DB.prepare(
    "SELECT picture_ext FROM customers WHERE username = ? LIMIT 1",
  )
    .bind(username)
    .first<{ picture_ext: string | null }>();
  let ext = String(row?.picture_ext ?? "");
  if (ext === "") {
    throw new ApiError("Picture not found.", 404);
  }

  if (ext === "") {
    // Accounts saved before the extension was stored still get their picture.
    const known = await loadCachedPicture(ctx.origin, username);
    if (!known) {
      throw new ApiError("Picture not found.", 404);
    }
    ext = known.ext;
  }

  // Do not download the picture: point the browser at the school URL. The
  // browser caches both this redirect and the school image, so it loads fast.
  return new Response(null, {
    status: 302,
    headers: {
      Location: studentPictureUrl(ctx.env, username, ext),
      "Cache-Control": "public, max-age=86400",
    },
  });
}

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------
async function handleMenu(ctx: Ctx): Promise<Response> {
  requireMethod(ctx.request, "GET");

  const cacheKey = catalogCacheKey(ctx.origin);
  try {
    const hit = await caches.default.match(cacheKey);
    if (hit) return hit;
  } catch {
    /* cache unavailable */
  }

  type ItemRow = {
    id: string;
    name: string;
    price: number;
    image: string;
    is_available: number;
    category: string | null;
  };
  type AddonRow = {
    id: string;
    name: string;
    price: number;
    kind: string;
    is_available: number;
  };
  type ProductRow = {
    id: string;
    shop_id: string;
    name: string;
    price: number;
    image: string;
    is_available: number;
    shop_available: number;
  };
  type OptionRow = {
    id: string;
    product_id: string;
    name: string;
    price: number;
    kind: string;
    is_available: number;
  };

  const results = await ctx.env.DB.batch([
    ctx.env.DB.prepare(
      "SELECT id, name, price, image, is_available, category FROM menu_items ORDER BY sort_order ASC, id ASC",
    ),
    ctx.env.DB.prepare(
      "SELECT id, name, price, kind, is_available FROM addons " +
        "ORDER BY CASE kind WHEN 'topping' THEN 0 ELSE 1 END, sort_order ASC, id ASC",
    ),
    ctx.env.DB.prepare("SELECT shop_id, addon_id FROM shop_addons"),
    ctx.env.DB.prepare(
      "SELECT p.id AS id, p.shop_id AS shop_id, p.name AS name, p.price AS price, " +
        "p.image AS image, p.is_available AS is_available, m.is_available AS shop_available " +
        "FROM shop_products p JOIN menu_items m ON m.id = p.shop_id " +
        "ORDER BY m.sort_order ASC, m.id ASC, p.sort_order ASC, p.id ASC",
    ),
    ctx.env.DB.prepare(
      "SELECT id, product_id, name, price, kind, is_available FROM product_options " +
        "ORDER BY product_id ASC, sort_order ASC, id ASC",
    ),
  ]);

  const itemRows = (results[0]?.results ?? []) as unknown as ItemRow[];
  const addonRows = (results[1]?.results ?? []) as unknown as AddonRow[];
  const linkRows = (results[2]?.results ?? []) as unknown as Array<{ shop_id: string; addon_id: string }>;
  const productRows = (results[3]?.results ?? []) as unknown as ProductRow[];
  const optionRows = (results[4]?.results ?? []) as unknown as OptionRow[];

  const items = itemRows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    price: round3(Number(row.price)),
    image: String(row.image),
    available: Boolean(row.is_available),
    category: String(row.category ?? ""),
  }));

  const shopIdsByAddon = new Map<string, string[]>();
  for (const row of linkRows) {
    const addonId = String(row.addon_id);
    const list = shopIdsByAddon.get(addonId) ?? [];
    list.push(String(row.shop_id));
    shopIdsByAddon.set(addonId, list);
  }

  const addons = addonRows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    price: round3(Number(row.price)),
    kind: String(row.kind),
    available: Boolean(row.is_available),
    shopIds: shopIdsByAddon.get(String(row.id)) ?? [],
  }));

  const products = productRows.map((row) => ({
    id: String(row.id),
    shopId: String(row.shop_id),
    name: String(row.name),
    price: round3(Number(row.price)),
    image: String(row.image),
    available: Boolean(row.is_available) && Boolean(row.shop_available),
  }));

  const productOptions = optionRows.map((row) => ({
    id: String(row.id),
    productId: String(row.product_id),
    name: String(row.name),
    price: round3(Number(row.price)),
    kind: String(row.kind) === "extra" ? "extra" : "side",
    available: Boolean(row.is_available),
  }));

  const payload = { items, addons, products, productOptions };
  const response = jsonResponse(200, payload, { "Cache-Control": "public, max-age=15" });
  ctx.exec.waitUntil(caches.default.put(cacheKey, response.clone()).catch(() => undefined));
  return response;
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------
type PreparedLine = {
  itemId: string;
  name: string;
  unitPrice: number;
  qty: number;
  addons: Array<{ id: string; name: string; price: number }>;
  addonsPrice: number;
  lineTotal: number;
};

async function handleCreateOrder(ctx: Ctx): Promise<Response> {
  requireMethod(ctx.request, "POST");
  requireCsrf(ctx);
  const user = requireRole(ctx, "customer");
  const body = await jsonBody(ctx.request);

  const rawLines = body.items;
  if (!Array.isArray(rawLines) || rawLines.length === 0) {
    throw new ApiError("Your cart is empty.", 422);
  }
  if (rawLines.length > 40) {
    throw new ApiError("That is too many items for one order.", 422);
  }

  // Load the authoritative catalog (the browser never supplies prices).
  // Items are shop products; a product is unavailable when its shop is off.
  const [menuResult, addonResult, optionResult, shopAddonResult] = await ctx.env.DB.batch([
    ctx.env.DB.prepare(
      "SELECT p.id AS id, p.shop_id AS shop_id, p.name AS name, p.price AS price, " +
        "p.is_available AS is_available, m.is_available AS shop_available " +
        "FROM shop_products p JOIN menu_items m ON m.id = p.shop_id",
    ),
    ctx.env.DB.prepare("SELECT id, name, price, is_available FROM addons"),
    ctx.env.DB.prepare("SELECT id, product_id, name, price, is_available FROM product_options"),
    ctx.env.DB.prepare("SELECT shop_id, addon_id FROM shop_addons"),
  ]);

  const menu = new Map<
    string,
    { name: string; price: number; available: boolean; shopId: string }
  >();
  const menuRows = (menuResult?.results ?? []) as unknown as Array<{
    id: string;
    shop_id: string;
    name: string;
    price: number;
    is_available: number;
    shop_available: number;
  }>;
  for (const row of menuRows) {
    menu.set(String(row.id), {
      name: String(row.name),
      price: round3(Number(row.price)),
      available: Boolean(row.is_available) && Boolean(row.shop_available),
      shopId: String(row.shop_id),
    });
  }

  const addons = new Map<
    string,
    { name: string; price: number; available: boolean; productId?: string }
  >();
  const addonRows = (addonResult?.results ?? []) as unknown as Array<{
    id: string;
    name: string;
    price: number;
    is_available: number;
  }>;
  for (const row of addonRows) {
    addons.set(String(row.id), {
      name: String(row.name),
      price: round3(Number(row.price)),
      available: Boolean(row.is_available),
    });
  }
  const optionRows = (optionResult?.results ?? []) as unknown as Array<{
    id: string;
    product_id: string;
    name: string;
    price: number;
    is_available: number;
  }>;
  for (const row of optionRows) {
    addons.set(String(row.id), {
      name: String(row.name),
      price: round3(Number(row.price)),
      available: Boolean(row.is_available),
      productId: String(row.product_id),
    });
  }

  const allowedAddons = new Set<string>();
  const shopAddonRows = (shopAddonResult?.results ?? []) as unknown as Array<{
    shop_id: string;
    addon_id: string;
  }>;
  for (const row of shopAddonRows) {
    allowedAddons.add(`${row.shop_id}|${row.addon_id}`);
  }

  const prepared: PreparedLine[] = [];
  let total = 0;

  for (const rawLine of rawLines) {
    if (typeof rawLine !== "object" || rawLine === null) {
      throw new ApiError("Each cart line must be an object.", 422);
    }
    const raw = rawLine as Record<string, unknown>;

    const itemId = raw.itemId;
    const item = typeof itemId === "string" ? menu.get(itemId) : undefined;
    if (!item) {
      throw new ApiError("One of the items is no longer on the menu.", 422);
    }
    if (!item.available) {
      throw new ApiError(`${item.name} is sold out right now.`, 409);
    }

    // JSON integers only: "2", 1.5 and out-of-range values are rejected.
    const qtyRaw = raw.qty;
    if (typeof qtyRaw !== "number" || !Number.isInteger(qtyRaw) || qtyRaw < 1 || qtyRaw > 99) {
      throw new ApiError("Each quantity must be a whole number from 1 to 99.", 422);
    }
    const qty = qtyRaw;

    const rawAddons = raw.addons === undefined || raw.addons === null ? [] : raw.addons;
    if (!Array.isArray(rawAddons)) {
      throw new ApiError("Add-ons must be a list.", 422);
    }

    const seen = new Set<string>();
    const lineAddons: PreparedLine["addons"] = [];
    let addonsPrice = 0;
    for (const addonId of rawAddons) {
      const addon = typeof addonId === "string" ? addons.get(addonId) : undefined;
      if (!addon) {
        throw new ApiError("One of the add-ons is no longer available.", 422);
      }
      if (seen.has(addonId as string)) continue;
      seen.add(addonId as string);
      if (addon.productId !== undefined) {
        if (addon.productId !== (itemId as string)) {
          throw new ApiError("One of the add-ons is not available for this item.", 422);
        }
      } else if (!allowedAddons.has(`${item.shopId}|${addonId as string}`)) {
        throw new ApiError("One of the add-ons is not available for this shop.", 422);
      }
      if (!addon.available) {
        throw new ApiError(`${addon.name} is currently unavailable.`, 409);
      }
      lineAddons.push({
        id: addonId as string,
        name: addon.name,
        price: addon.price,
      });
      addonsPrice += addon.price;
    }

    addonsPrice = round2(addonsPrice);
    const unitPrice = item.price;
    const lineTotal = round3(unitPrice * qty + addonsPrice);
    total += lineTotal;

    prepared.push({
      itemId: itemId as string,
      name: item.name,
      unitPrice,
      qty,
      addons: lineAddons,
      addonsPrice,
      lineTotal,
    });
  }

  total = round3(total);
  const customerName = user.name;
  const customerId = user.id;
  const now = isoNow();
  const ymd = now.slice(0, 10).replace(/-/g, "");

  let orderId: number | null = null;
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 3 && orderId === null; attempt++) {
    const orderCode = `SC-${ymd}-${randomHex(3).toUpperCase()}`;
    const statements = [
      ctx.env.DB.prepare(
        "INSERT INTO orders (order_code, customer_id, status, total_amount, created_at, updated_at) " +
          "VALUES (?, ?, 'pending', ?, ?, ?)",
      ).bind(orderCode, customerId, total, now, now),
      ...prepared.map((line) =>
        ctx.env.DB.prepare(
          "INSERT INTO order_items " +
            "(order_id, item_id, item_name, unit_price, qty, addons_json, addons_price, line_total) " +
            "SELECT id, ?, ?, ?, ?, ?, ?, ? FROM orders WHERE order_code = ?",
        ).bind(
          line.itemId,
          line.name,
          line.unitPrice,
          line.qty,
          JSON.stringify(line.addons),
          line.addonsPrice,
          line.lineTotal,
          orderCode,
        ),
      ),
      // Billing ledger: one immutable bill per placed order.
      ctx.env.DB.prepare(
        "INSERT INTO bills (order_id, customer_name, items, total_amount, created_at) " +
          "SELECT id, ?, ?, ?, ? FROM orders WHERE order_code = ?",
      ).bind(customerName, JSON.stringify(prepared), total, now, orderCode),
    ];
    try {
      await ctx.env.DB.batch(statements);
      const created = await ctx.env.DB.prepare(
        "SELECT id FROM orders WHERE order_code = ? LIMIT 1",
      )
        .bind(orderCode)
        .first<{ id: number }>();
      orderId = created ? Number(created.id) : null;
    } catch (error) {
      lastError = error;
      const message = String(error);
      if (!message.includes("UNIQUE") || !message.includes("order_code")) {
        throw error;
      }
    }
  }
  if (orderId === null) {
    throw lastError instanceof Error ? lastError : new Error("Order could not be created.");
  }

  const order = await fetchOrder(ctx.env.DB, orderId);
  if (!order) {
    throw new Error("Order was created but could not be reloaded.");
  }
  return jsonResponse(201, { order });
}

async function handleListOrders(ctx: Ctx): Promise<Response> {
  requireMethod(ctx.request, "GET");
  const user = requireUser(ctx);

  const rawLimit = ctx.url.searchParams.get("limit");
  let limit = 20;
  if (rawLimit !== null) {
    const trimmed = rawLimit.trim();
    const parsed = /^[0-9]+$/.test(trimmed) ? Number(trimmed) : NaN;
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      throw new ApiError("Limit must be between 1 and 100.", 422);
    }
    limit = parsed;
  }

  const rawOffset = ctx.url.searchParams.get("offset");
  let offset = 0;
  if (rawOffset !== null) {
    const trimmed = rawOffset.trim();
    const parsed = /^[0-9]+$/.test(trimmed) ? Number(trimmed) : NaN;
    if (!Number.isInteger(parsed) || parsed < 0) {
      throw new ApiError("Offset must be zero or more.", 422);
    }
    offset = parsed;
  }

  const status = ctx.url.searchParams.get("status") ?? "";
  if (status !== "" && !isOrderStatus(status)) {
    throw new ApiError("Unknown order status filter.", 422);
  }

  const where: string[] = [];
  const params: Array<string | number> = [];

  // The order queue belongs to employees only; admins use the overview stats.
  if (user.role === "customer") {
    where.push("o.customer_id = ?");
    params.push(user.id);
  } else if (user.role !== "employee") {
    throw new ApiError("You do not have permission to do that.", 403);
  }

  if (status !== "") {
    where.push("o.status = ?");
    params.push(status);
  }

  let sql = ORDER_SELECT_SQL;
  if (where.length > 0) sql += " WHERE " + where.join(" AND ");
  sql += " ORDER BY o.created_at DESC, o.id DESC LIMIT ? OFFSET ?";
  params.push(limit, offset);

  const result = await ctx.env.DB.prepare(sql)
    .bind(...params)
    .all<OrderRow>();

  return jsonResponse(200, { orders: await hydrateOrders(ctx.env.DB, result.results ?? []) });
}

async function handleUpdateStatus(ctx: Ctx): Promise<Response> {
  requireMethod(ctx.request, "POST");
  requireCsrf(ctx);
  requireRole(ctx, "employee");
  const body = await jsonBody(ctx.request);

  const rawOrderId = body.orderId;
  let orderId: number | null = null;
  if (typeof rawOrderId === "number" && Number.isInteger(rawOrderId) && rawOrderId >= 1) {
    orderId = rawOrderId;
  } else if (typeof rawOrderId === "string" && /^[0-9]+$/.test(rawOrderId.trim())) {
    const parsed = Number(rawOrderId.trim());
    if (parsed >= 1) orderId = parsed;
  }
  const newStatus = body.status;

  if (orderId === null) {
    throw new ApiError("A valid order id is required.", 422);
  }
  if (!isOrderStatus(newStatus)) {
    throw new ApiError("Unknown order status.", 422);
  }

  const row = await ctx.env.DB.prepare("SELECT status FROM orders WHERE id = ? LIMIT 1")
    .bind(orderId)
    .first<{ status: string }>();
  if (!row) {
    throw new ApiError("Order not found.", 404);
  }

  const current = String(row.status);
  if (current !== newStatus) {
    const allowed = NEXT_STATUSES[current as OrderStatus] ?? [];
    if (!allowed.includes(newStatus)) {
      throw new ApiError(`An order cannot move from ${current} to ${newStatus}.`, 409);
    }
    const update = await ctx.env.DB.prepare(
      "UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND status = ?",
    )
      .bind(newStatus, isoNow(), orderId, current)
      .run();
    if (!update.meta.changes) {
      // Another staff member changed the order first; re-check on fresh state.
      const again = await ctx.env.DB.prepare("SELECT status FROM orders WHERE id = ? LIMIT 1")
        .bind(orderId)
        .first<{ status: string }>();
      if (!again) throw new ApiError("Order not found.", 404);
      if (String(again.status) !== newStatus) {
        throw new ApiError(`An order cannot move from ${again.status} to ${newStatus}.`, 409);
      }
    }
  }

  const order = await fetchOrder(ctx.env.DB, orderId);
  if (!order) {
    throw new Error("Order was updated but could not be reloaded.");
  }
  return jsonResponse(200, { order });
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------
async function handleAdminOverview(ctx: Ctx): Promise<Response> {
  requireMethod(ctx.request, "GET");
  requireRole(ctx, "admin");

  type StatsRow = {
    total_orders: number;
    active_orders: number;
    pending_orders: number;
    completed_orders: number;
    cancelled_orders: number;
    revenue_today: number;
    orders_today: number;
  };
  type CustomerAccountRow = {
    id: number;
    username: string;
    created_at: string;
    order_count: number;
  };
  type StaffAccountRow = { id: number; username: string; full_name: string; created_at: string };
  type OverviewMenuRow = {
    id: string;
    name: string;
    price: number;
    image: string;
    is_available: number;
    category: string | null;
  };

  const results = await ctx.env.DB.batch([
    ctx.env.DB.prepare(
      "SELECT " +
        "COUNT(*) AS total_orders, " +
        "COALESCE(SUM(CASE WHEN status IN ('pending','preparing','ready') THEN 1 ELSE 0 END), 0) AS active_orders, " +
        "COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_orders, " +
        "COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_orders, " +
        "COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_orders, " +
        "COALESCE(SUM(CASE WHEN status <> 'cancelled' AND substr(created_at, 1, 10) = date('now') THEN total_amount ELSE 0 END), 0) AS revenue_today, " +
        "COALESCE(SUM(CASE WHEN status <> 'cancelled' AND substr(created_at, 1, 10) = date('now') THEN 1 ELSE 0 END), 0) AS orders_today " +
        "FROM orders",
    ),
    ctx.env.DB.prepare(
      "SELECT created_at, total_amount FROM orders WHERE status <> 'cancelled'",
    ),
    ctx.env.DB.prepare(
      "SELECT id, username, full_name, status, created_at, reviewed_at FROM employee_requests ORDER BY created_at DESC, id DESC",
    ),
    ctx.env.DB.prepare(
      "SELECT r.id, r.employee_id, e.full_name, r.name, r.category, r.image, r.status, r.shop_id, r.created_at, r.reviewed_at " +
        "FROM shop_requests r JOIN employees e ON e.id = r.employee_id ORDER BY r.created_at DESC, r.id DESC",
    ),
    ctx.env.DB.prepare(
      "SELECT c.id AS id, c.username AS username, c.created_at AS created_at, COUNT(o.id) AS order_count " +
        "FROM customers c LEFT JOIN orders o ON o.customer_id = c.id " +
        "GROUP BY c.id ORDER BY c.created_at ASC, c.id ASC",
    ),
    ctx.env.DB.prepare("SELECT id, username, full_name, created_at FROM employees ORDER BY id ASC"),
    ctx.env.DB.prepare("SELECT id, username, full_name, created_at FROM admins ORDER BY id ASC"),
    ctx.env.DB.prepare(
      "SELECT id, name, price, image, is_available, category FROM menu_items ORDER BY sort_order ASC, id ASC",
    ),
  ]);

  const row = (results[0]?.results?.[0] ?? undefined) as StatsRow | undefined;
  const stats = {
    totalOrders: Number(row?.total_orders ?? 0),
    activeOrders: Number(row?.active_orders ?? 0),
    pendingOrders: Number(row?.pending_orders ?? 0),
    completedOrders: Number(row?.completed_orders ?? 0),
    cancelledOrders: Number(row?.cancelled_orders ?? 0),
    revenueToday: round3(Number(row?.revenue_today ?? 0)),
    ordersToday: Number(row?.orders_today ?? 0),
  };

  const orderRows = (results[1]?.results ?? []) as unknown as Array<{
    created_at: string;
    total_amount: number;
  }>;
  const series = buildSalesSeries(orderRows);

  const employeeRequestBody = (results[2]?.results ?? []) as unknown as EmployeeRequestRow[];
  const employeeRequests = employeeRequestBody.map(employeeRequestJson);

  const shopRequestBody = (results[3]?.results ?? []) as unknown as ShopRequestRow[];
  const shopRequests = shopRequestBody.map(shopRequestJson);

  const customerRows = (results[4]?.results ?? []) as unknown as CustomerAccountRow[];
  const customers = customerRows.map((r) => ({
    id: Number(r.id),
    username: String(r.username),
    orderCount: Number(r.order_count),
    createdAt: isoTime(r.created_at),
  }));

  const employeeRows = (results[5]?.results ?? []) as unknown as StaffAccountRow[];
  const employees = employeeRows.map((r) => ({
    id: Number(r.id),
    username: String(r.username),
    name: String(r.full_name),
    createdAt: isoTime(r.created_at),
  }));

  const adminRows = (results[6]?.results ?? []) as unknown as StaffAccountRow[];
  const admins = adminRows.map((r) => ({
    id: Number(r.id),
    username: String(r.username),
    name: String(r.full_name),
    createdAt: isoTime(r.created_at),
  }));

  const menuRows = (results[7]?.results ?? []) as unknown as OverviewMenuRow[];
  const menu = menuRows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    price: round3(Number(r.price)),
    image: String(r.image),
    available: Boolean(r.is_available),
    category: String(r.category ?? ""),
  }));

  return jsonResponse(200, {
    stats,
    series,
    employeeRequests,
    shopRequests,
    users: {
      customers,
      employees,
      admins,
      counts: {
        customers: customers.length,
        employees: employees.length,
        admins: admins.length,
      },
    },
    menu,
  });
}

async function handleAdminMenu(ctx: Ctx): Promise<Response> {
  requireMethod(ctx.request, "POST");
  requireCsrf(ctx);
  requireRole(ctx, "admin");
  const body = await jsonBody(ctx.request);

  const itemId = bodyString(body, "itemId", 1, 60);

  // Delete a shop and everything it sells (orders keep their snapshots).
  if (body.delete === true) {
    const row = await ctx.env.DB.prepare("SELECT id FROM menu_items WHERE id = ? LIMIT 1")
      .bind(itemId)
      .first<{ id: string }>();
    if (!row) {
      throw new ApiError("Shop not found.", 404);
    }
    await ctx.env.DB.batch([
      ctx.env.DB.prepare(
        "DELETE FROM product_options WHERE product_id IN (SELECT id FROM shop_products WHERE shop_id = ?)",
      ).bind(itemId),
      ctx.env.DB.prepare("DELETE FROM shop_products WHERE shop_id = ?").bind(itemId),
      ctx.env.DB.prepare("DELETE FROM shop_addons WHERE shop_id = ?").bind(itemId),
      ctx.env.DB.prepare("DELETE FROM menu_items WHERE id = ?").bind(itemId),
    ]);
    await invalidateCatalog(ctx.origin);
    return jsonResponse(200, { ok: true, deleted: itemId });
  }

  const available = body.available;
  if (typeof available !== "boolean") {
    throw new ApiError("Available must be true or false.", 422);
  }

  const row = await ctx.env.DB.prepare("SELECT id, name FROM menu_items WHERE id = ? LIMIT 1")
    .bind(itemId)
    .first<{ id: string; name: string }>();
  if (!row) {
    throw new ApiError("Shop not found.", 404);
  }

  await ctx.env.DB.prepare("UPDATE menu_items SET is_available = ? WHERE id = ?")
    .bind(available ? 1 : 0, itemId)
    .run();
  await invalidateCatalog(ctx.origin);

  return jsonResponse(200, {
    item: { id: String(row.id), name: String(row.name), available },
  });
}

// ---------------------------------------------------------------------------
// Sales graph buckets
// ---------------------------------------------------------------------------
type SalesBucket = { label: string; revenue: number; orders: number };

function buildSalesSeries(
  rows: Array<{ created_at: string; total_amount: number }>,
): Record<"day" | "week" | "month" | "year" | "total", SalesBucket[]> {
  const now = new Date();
  const year = now.getUTCFullYear();
  const todayStart = Date.UTC(year, now.getUTCMonth(), now.getUTCDate());
  const DAY = 86400000;
  const todayKey = new Date(todayStart).toISOString().slice(0, 10);

  const day = Array.from({ length: 24 }, (_, hour) => ({
    label: String(hour).padStart(2, "0"),
    revenue: 0,
    orders: 0,
  }));

  // This week, Sunday to Saturday.
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const weekIndex = new Map<string, number>();
  const weekStart = todayStart - now.getUTCDay() * DAY;
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart + i * DAY);
    weekIndex.set(d.toISOString().slice(0, 10), i);
    return { label: weekdays[d.getUTCDay()], revenue: 0, orders: 0 };
  });

  // This month, day 1 to the last day of the month (28, 29, 30 or 31).
  const monthIndex = new Map<string, number>();
  const monthStart = Date.UTC(year, now.getUTCMonth(), 1);
  const daysInMonth = new Date(Date.UTC(year, now.getUTCMonth() + 1, 0)).getUTCDate();
  const month = Array.from({ length: daysInMonth }, (_, i) => {
    const d = new Date(monthStart + i * DAY);
    monthIndex.set(d.toISOString().slice(0, 10), i);
    return { label: String(d.getUTCDate()), revenue: 0, orders: 0 };
  });

  const monthNames = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const yearBuckets = monthNames.map((label) => ({ label, revenue: 0, orders: 0 }));
  const totalMap = new Map<string, SalesBucket>();

  for (const row of rows) {
    const iso = isoTime(row.created_at);
    const amount = Number(row.total_amount) || 0;
    const key = iso.slice(0, 10);
    if (key === todayKey) {
      const bucket = day[Number(iso.slice(11, 13))];
      if (bucket) {
        bucket.revenue += amount;
        bucket.orders += 1;
      }
    }
    const wi = weekIndex.get(key);
    if (wi !== undefined) {
      week[wi].revenue += amount;
      week[wi].orders += 1;
    }
    const mi = monthIndex.get(key);
    if (mi !== undefined) {
      month[mi].revenue += amount;
      month[mi].orders += 1;
    }
    if (iso.slice(0, 4) === String(year)) {
      const bucket = yearBuckets[Number(iso.slice(5, 7)) - 1];
      if (bucket) {
        bucket.revenue += amount;
        bucket.orders += 1;
      }
    }
    const y = iso.slice(0, 4);
    const tb = totalMap.get(y) ?? { label: y, revenue: 0, orders: 0 };
    tb.revenue += amount;
    tb.orders += 1;
    totalMap.set(y, tb);
  }
  if (totalMap.size === 0) {
    totalMap.set(String(year), { label: String(year), revenue: 0, orders: 0 });
  }
  const clean = (list: SalesBucket[]): SalesBucket[] =>
    list.map((b) => ({ label: b.label, revenue: round3(b.revenue), orders: b.orders }));

  return {
    day: clean(day),
    week: clean(week),
    month: clean(month),
    year: clean(yearBuckets),
    total: clean([...totalMap.values()].sort((a, b) => a.label.localeCompare(b.label))),
  };
}

// ---------------------------------------------------------------------------
// Requests + approvals
// ---------------------------------------------------------------------------
type EmployeeRequestRow = {
  id: number;
  username: string;
  full_name: string;
  status: string;
  created_at: string;
  reviewed_at: string | null;
  password_hash?: string;
};

type ShopRequestRow = {
  id: number;
  employee_id: number;
  full_name?: string | null;
  name: string;
  category: string | null;
  image: string;
  status: string;
  shop_id: string | null;
  created_at: string;
  reviewed_at: string | null;
};

function employeeRequestJson(row: EmployeeRequestRow) {
  return {
    id: Number(row.id),
    username: String(row.username),
    name: String(row.full_name),
    status: String(row.status),
    createdAt: isoTime(row.created_at),
    reviewedAt: row.reviewed_at ? isoTime(row.reviewed_at) : null,
  };
}

function shopRequestJson(row: ShopRequestRow) {
  return {
    id: Number(row.id),
    employeeId: Number(row.employee_id),
    employeeName: row.full_name ? String(row.full_name) : "",
    name: String(row.name),
    category: String(row.category ?? ""),
    image: String(row.image),
    status: String(row.status),
    shopId: row.shop_id ? String(row.shop_id) : null,
    createdAt: isoTime(row.created_at),
    reviewedAt: row.reviewed_at ? isoTime(row.reviewed_at) : null,
  };
}

function parseRequestId(value: unknown): number {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1) return value;
  if (typeof value === "string" && /^[0-9]+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    if (parsed >= 1) return parsed;
  }
  throw new ApiError("A valid request id is required.", 422);
}

async function uniqueShopId(db: D1Database, name: string): Promise<string> {
  const base =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "shop";
  let candidate = base;
  for (let i = 2; i < 100; i++) {
    const hit = await db.prepare("SELECT id FROM menu_items WHERE id = ? LIMIT 1").bind(candidate).first();
    if (!hit) return candidate;
    candidate = `${base}-${i}`;
  }
  return `${base}-${randomHex(2)}`;
}

async function handleAdminRequests(ctx: Ctx): Promise<Response> {
  requireMethod(ctx.request, "POST");
  requireCsrf(ctx);
  requireRole(ctx, "admin");
  const body = await jsonBody(ctx.request);
  const db = ctx.env.DB;

  const type = body.type;
  if (type !== "employee" && type !== "shop") {
    throw new ApiError("Unknown request type.", 422);
  }
  const action = body.action;
  if (action !== "approve" && action !== "reject") {
    throw new ApiError("Unknown request action.", 422);
  }
  const id = parseRequestId(body.id);
  const now = isoNow();

  if (type === "employee") {
    const row = await db
      .prepare(
        "SELECT id, username, full_name, password_hash, status, created_at, reviewed_at FROM employee_requests WHERE id = ? LIMIT 1",
      )
      .bind(id)
      .first<EmployeeRequestRow>();
    if (!row) throw new ApiError("Request not found.", 404);
    if (row.status !== "pending") throw new ApiError("That request was already reviewed.", 409);

    if (action === "approve") {
      const [employee, admin] = await Promise.all([
        db.prepare("SELECT id FROM employees WHERE username = ? LIMIT 1").bind(row.username).first(),
        db.prepare("SELECT id FROM admins WHERE username = ? LIMIT 1").bind(row.username).first(),
      ]);
      if (employee || admin) throw new ApiError("That username is already taken.", 409);
      try {
        await db
          .prepare("INSERT INTO employees (username, password_hash, full_name, created_at) VALUES (?, ?, ?, ?)")
          .bind(String(row.username), String(row.password_hash ?? ""), String(row.full_name), now)
          .run();
      } catch (error) {
        if (String(error).includes("UNIQUE")) {
          throw new ApiError("That username is already taken.", 409);
        }
        throw error;
      }
    }
    await db
      .prepare("UPDATE employee_requests SET status = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'")
      .bind(action === "approve" ? "approved" : "rejected", now, id)
      .run();
    const updated = await db
      .prepare("SELECT id, username, full_name, status, created_at, reviewed_at FROM employee_requests WHERE id = ? LIMIT 1")
      .bind(id)
      .first<EmployeeRequestRow>();
    if (!updated) throw new Error("Request was updated but could not be reloaded.");
    return jsonResponse(200, { ok: true, request: employeeRequestJson(updated) });
  }

  const shopRow = await db
    .prepare(
      "SELECT r.id, r.employee_id, e.full_name, r.name, r.category, r.image, r.status, r.shop_id, r.created_at, r.reviewed_at " +
        "FROM shop_requests r JOIN employees e ON e.id = r.employee_id WHERE r.id = ? LIMIT 1",
    )
    .bind(id)
    .first<ShopRequestRow>();
  if (!shopRow) throw new ApiError("Request not found.", 404);
  if (shopRow.status !== "pending") throw new ApiError("That request was already reviewed.", 409);

  if (action === "approve") {
    const shopId = await uniqueShopId(db, String(shopRow.name));
    const sortRow = await db
      .prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM menu_items")
      .first<{ next: number }>();
    await db.batch([
      db
        .prepare(
          "INSERT INTO menu_items (id, name, price, image, is_available, sort_order, category, owner_id) VALUES (?, ?, 0, ?, 1, ?, ?, ?)",
        )
        .bind(
          shopId,
          String(shopRow.name),
          String(shopRow.image),
          Number(sortRow?.next ?? 1),
          String(shopRow.category ?? "Other"),
          Number(shopRow.employee_id),
        ),
      db
        .prepare("UPDATE shop_requests SET status = 'approved', shop_id = ?, reviewed_at = ? WHERE id = ? AND status = 'pending'")
        .bind(shopId, now, id),
    ]);
  } else {
    await db
      .prepare("UPDATE shop_requests SET status = 'rejected', reviewed_at = ? WHERE id = ? AND status = 'pending'")
      .bind(now, id)
      .run();
  }
  await invalidateCatalog(ctx.origin);
  const updated = await db
    .prepare(
      "SELECT r.id, r.employee_id, e.full_name, r.name, r.category, r.image, r.status, r.shop_id, r.created_at, r.reviewed_at " +
        "FROM shop_requests r JOIN employees e ON e.id = r.employee_id WHERE r.id = ? LIMIT 1",
    )
    .bind(id)
    .first<ShopRequestRow>();
  if (!updated) throw new Error("Request was updated but could not be reloaded.");
  return jsonResponse(200, { ok: true, request: shopRequestJson(updated) });
}

// ---------------------------------------------------------------------------
// Employee workspace: shop requests + own shops + products
// ---------------------------------------------------------------------------
function parseImageDataUrl(value: unknown, maxBytes: number): { mime: string; data: string } {
  if (typeof value !== "string") {
    throw new ApiError("An image is required.", 422);
  }
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i.exec(value);
  if (!match) {
    throw new ApiError("Upload a PNG, JPEG or WebP image.", 422);
  }
  const rawType = match[1].toLowerCase();
  const mime = rawType === "jpg" ? "image/jpeg" : `image/${rawType}`;
  const data = match[2].replace(/\s+/g, "");
  const padding = data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;
  const bytes = Math.floor((data.length * 3) / 4) - padding;
  if (bytes < 16) throw new ApiError("That image is empty.", 422);
  if (bytes > maxBytes) {
    throw new ApiError("That image is too large. Choose a smaller image.", 422);
  }
  return { mime, data };
}

async function storeMedia(db: D1Database, mime: string, data: string): Promise<string> {
  const id = `m_${randomHex(8)}`;
  await db
    .prepare("INSERT INTO media (id, mime, data, created_at) VALUES (?, ?, ?, ?)")
    .bind(id, mime, data, isoNow())
    .run();
  return id;
}

function parseOptions(value: unknown, label: string): Array<{ name: string; price: number }> {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ApiError(`${label} must be a list.`, 422);
  if (value.length > 20) throw new ApiError(`Add at most 20 ${label.toLowerCase()}.`, 422);
  return value.map((raw) => {
    if (typeof raw !== "object" || raw === null) {
      throw new ApiError(`${label} need a name and a price.`, 422);
    }
    const item = raw as Record<string, unknown>;
    const nameRaw = item.name;
    const name = typeof nameRaw === "string" ? nameRaw.trim() : "";
    if (!name || [...name].length > 40) {
      throw new ApiError(`${label} need a name of 1–40 characters.`, 422);
    }
    const priceRaw = item.price;
    if (typeof priceRaw !== "number" || !Number.isFinite(priceRaw) || priceRaw < 0 || priceRaw > 100000) {
      throw new ApiError(`${label} need a price from 0 to 100000.`, 422);
    }
    return { name, price: round3(priceRaw) };
  });
}

async function handleEmployeeShops(ctx: Ctx): Promise<Response> {
  const method = ctx.request.method.toUpperCase();
  if (method === "GET") {
    requireMethod(ctx.request, "GET");
    const user = requireRole(ctx, "employee");
    const db = ctx.env.DB;

    type ShopRow = {
      id: string;
      name: string;
      category: string | null;
      image: string;
      is_available: number;
    };
    const [requestResult, shopResult] = await db.batch([
      db
        .prepare(
          "SELECT r.id, r.employee_id, e.full_name, r.name, r.category, r.image, r.status, r.shop_id, r.created_at, r.reviewed_at " +
            "FROM shop_requests r JOIN employees e ON e.id = r.employee_id WHERE r.employee_id = ? ORDER BY r.created_at DESC, r.id DESC",
        )
        .bind(user.id),
      db
        .prepare(
          "SELECT id, name, category, image, is_available FROM menu_items WHERE owner_id = ? ORDER BY sort_order ASC, id ASC",
        )
        .bind(user.id),
    ]);
    const requests = ((requestResult?.results ?? []) as unknown as ShopRequestRow[]).map(shopRequestJson);
    const shopRows = (shopResult?.results ?? []) as unknown as ShopRow[];
    if (shopRows.length === 0) {
      return jsonResponse(200, { requests, shops: [] });
    }

    const shopIds = shopRows.map((s) => String(s.id));
    const shopPlaceholders = shopIds.map(() => "?").join(", ");
    type ProductRow = {
      id: string;
      shop_id: string;
      name: string;
      price: number;
      image: string;
      is_available: number;
      sort_order: number;
    };
    type OptionRow = {
      id: string;
      product_id: string;
      name: string;
      price: number;
      kind: string;
      is_available: number;
      sort_order: number;
    };
    const productResult = await db
      .prepare(
        `SELECT id, shop_id, name, price, image, is_available, sort_order FROM shop_products WHERE shop_id IN (${shopPlaceholders}) ORDER BY sort_order ASC, id ASC`,
      )
      .bind(...shopIds)
      .all<ProductRow>();
    const productRows = productResult.results ?? [];

    const optionsByProduct = new Map<string, Array<Record<string, unknown>>>();
    if (productRows.length > 0) {
      const productIds = productRows.map((p) => String(p.id));
      const productPlaceholders = productIds.map(() => "?").join(", ");
      const optionResult = await db
        .prepare(
          `SELECT id, product_id, name, price, kind, is_available, sort_order FROM product_options WHERE product_id IN (${productPlaceholders}) ORDER BY sort_order ASC, id ASC`,
        )
        .bind(...productIds)
        .all<OptionRow>();
      for (const row of optionResult.results ?? []) {
        const list = optionsByProduct.get(String(row.product_id)) ?? [];
        list.push({
          id: String(row.id),
          productId: String(row.product_id),
          name: String(row.name),
          price: round3(Number(row.price)),
          kind: String(row.kind) === "extra" ? "extra" : "side",
          available: Boolean(row.is_available),
          sortOrder: Number(row.sort_order),
        });
        optionsByProduct.set(String(row.product_id), list);
      }
    }

    const shops = shopRows.map((shop) => ({
      id: String(shop.id),
      name: String(shop.name),
      category: String(shop.category ?? ""),
      image: String(shop.image),
      available: Boolean(shop.is_available),
      products: productRows
        .filter((p) => String(p.shop_id) === String(shop.id))
        .map((p) => ({
          id: String(p.id),
          name: String(p.name),
          price: round3(Number(p.price)),
          image: String(p.image),
          available: Boolean(p.is_available),
          sortOrder: Number(p.sort_order),
          options: optionsByProduct.get(String(p.id)) ?? [],
        })),
    }));

    return jsonResponse(200, { requests, shops });
  }

  requireMethod(ctx.request, "POST");
  requireCsrf(ctx);
  const user = requireRole(ctx, "employee");
  const body = await jsonBody(ctx.request);
  const db = ctx.env.DB;
  const action = body.action;

  if (action === "request") {
    const name = bodyString(body, "name", 2, 60);
    const category = bodyString(body, "category", 2, 40);
    const image = parseImageDataUrl(body.image, 65000);
    const mediaId = await storeMedia(db, image.mime, image.data);
    const imageUrl = `/api/media.php?id=${mediaId}`;
    const now = isoNow();
    const result = await db
      .prepare(
        "INSERT INTO shop_requests (employee_id, name, category, image, status, created_at) VALUES (?, ?, ?, ?, 'pending', ?)",
      )
      .bind(user.id, name, category, imageUrl, now)
      .run();
    return jsonResponse(201, {
      request: {
        id: Number(result.meta.last_row_id),
        employeeId: user.id,
        employeeName: user.name,
        name,
        category,
        image: imageUrl,
        status: "pending",
        shopId: null,
        createdAt: now,
        reviewedAt: null,
      },
    });
  }

  if (action === "create-product") {
    const shopId = bodyString(body, "shopId", 1, 60);
    const name = bodyString(body, "name", 1, 80);
    const priceRaw = body.price;
    if (
      typeof priceRaw !== "number" ||
      !Number.isFinite(priceRaw) ||
      priceRaw < 0 ||
      priceRaw > 100000
    ) {
      throw new ApiError("Price must be a number from 0 to 100000.", 422);
    }
    const price = round3(priceRaw);
    const image = parseImageDataUrl(body.image, 65000);
    const sides = parseOptions(body.sides, "Side options");
    const extras = parseOptions(body.extras, "Extras");

    const shop = await db
      .prepare("SELECT id, owner_id FROM menu_items WHERE id = ? LIMIT 1")
      .bind(shopId)
      .first<{ id: string; owner_id: number | null }>();
    if (!shop) throw new ApiError("Shop not found.", 404);
    if (Number(shop.owner_id) !== user.id) {
      throw new ApiError("You can only add food to your own shops.", 403);
    }

    const imageUrl = `/api/media.php?id=${await storeMedia(db, image.mime, image.data)}`;
    const sortRow = await db
      .prepare("SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM shop_products WHERE shop_id = ?")
      .bind(shopId)
      .first<{ next: number }>();
    const sortOrder = Number(sortRow?.next ?? 1);

    let productId = "";
    for (let i = 0; i < 5; i++) {
      const candidate = `${shopId}-${randomHex(3)}`;
      const hit = await db
        .prepare("SELECT id FROM shop_products WHERE id = ? LIMIT 1")
        .bind(candidate)
        .first();
      if (!hit) {
        productId = candidate;
        break;
      }
    }
    if (!productId) productId = `${shopId}-${randomHex(6)}`;

    const options = [
      ...sides.map((option, index) => ({
        id: `opt_${randomHex(5)}`,
        productId,
        name: option.name,
        price: option.price,
        kind: "side" as const,
        sortOrder: index + 1,
      })),
      ...extras.map((option, index) => ({
        id: `opt_${randomHex(5)}`,
        productId,
        name: option.name,
        price: option.price,
        kind: "extra" as const,
        sortOrder: index + 1,
      })),
    ];

    const statements = [
      db
        .prepare(
          "INSERT INTO shop_products (id, shop_id, name, price, image, is_available, sort_order) VALUES (?, ?, ?, ?, ?, 1, ?)",
        )
        .bind(productId, shopId, name, price, imageUrl, sortOrder),
      ...options.map((option) =>
        db
          .prepare(
            "INSERT INTO product_options (id, product_id, name, price, kind, is_available, sort_order) VALUES (?, ?, ?, ?, ?, 1, ?)",
          )
          .bind(option.id, option.productId, option.name, option.price, option.kind, option.sortOrder),
      ),
    ];
    await db.batch(statements);
    await invalidateCatalog(ctx.origin);

    return jsonResponse(201, {
      product: {
        id: productId,
        shopId,
        name,
        price,
        image: imageUrl,
        available: true,
        sortOrder,
        options: options.map((option) => ({
          id: option.id,
          productId: option.productId,
          name: option.name,
          price: option.price,
          kind: option.kind,
          available: true,
          sortOrder: option.sortOrder,
        })),
      },
    });
  }

  throw new ApiError("Unknown action.", 422);
}

// ---------------------------------------------------------------------------
// Uploaded images (stored in D1, served as public media)
// ---------------------------------------------------------------------------
async function handleMedia(ctx: Ctx): Promise<Response> {
  requireMethod(ctx.request, "GET");
  const id = ctx.url.searchParams.get("id") ?? "";
  if (!/^[a-z0-9_-]{1,64}$/.test(id)) {
    throw new ApiError("Image not found.", 404);
  }
  const row = await ctx.env.DB.prepare("SELECT mime, data FROM media WHERE id = ? LIMIT 1")
    .bind(id)
    .first<{ mime: string; data: string }>();
  if (!row) {
    throw new ApiError("Image not found.", 404);
  }
  const etag = `"${id}"`;
  if (ctx.request.headers.get("If-None-Match") === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  }
  let bytes: Uint8Array;
  try {
    const binary = atob(String(row.data));
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  } catch {
    throw new ApiError("Image not found.", 404);
  }
  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": String(row.mime),
      "Content-Length": String(bytes.length),
      ETag: etag,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
