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
// /api/menu.php, /api/orders/{create,list,status}.php, /api/admin/{overview,menu}.php.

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
import { verifyPassword } from "./password";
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

    // Everything outside /api/* is the static SPA (index.html, assets, figma, fonts).
    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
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

  if (!row || !(await verifyPassword(password, String(row.password_hash)))) {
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

  type ItemRow = {
    id: string;
    name: string;
    price: number;
    image: string;
    is_available: number;
    sort_order: number;
  };
  type AddonRow = {
    id: string;
    name: string;
    price: number;
    kind: string;
    is_available: number;
    sort_order: number;
  };

  const itemResult = await ctx.env.DB.prepare(
    "SELECT id, name, price, image, is_available, sort_order FROM menu_items " +
      "ORDER BY sort_order ASC, id ASC",
  ).all<ItemRow>();
  const items = (itemResult.results ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    price: round3(Number(row.price)),
    image: String(row.image),
    available: Boolean(row.is_available),
    sortOrder: Number(row.sort_order),
  }));

  const addonResult = await ctx.env.DB.prepare(
    "SELECT id, name, price, kind, is_available, sort_order FROM addons " +
      "ORDER BY CASE kind WHEN 'topping' THEN 0 ELSE 1 END, sort_order ASC, id ASC",
  ).all<AddonRow>();

  // Which shops each add-on relates to (the product page filters by shop).
  const linkResult = await ctx.env.DB.prepare("SELECT shop_id, addon_id FROM shop_addons")
    .all<{ shop_id: string; addon_id: string }>();
  const shopIdsByAddon = new Map<string, string[]>();
  for (const row of linkResult.results ?? []) {
    const addonId = String(row.addon_id);
    const list = shopIdsByAddon.get(addonId) ?? [];
    list.push(String(row.shop_id));
    shopIdsByAddon.set(addonId, list);
  }

  const addons = (addonResult.results ?? []).map((row) => ({
    id: String(row.id),
    name: String(row.name),
    price: round3(Number(row.price)),
    kind: String(row.kind),
    available: Boolean(row.is_available),
    sortOrder: Number(row.sort_order),
    shopIds: shopIdsByAddon.get(String(row.id)) ?? [],
  }));

  // Products sold by each shop; a product is orderable only while both the
  // product and its shop are available.
  type ProductRow = {
    id: string;
    shop_id: string;
    name: string;
    price: number;
    image: string;
    is_available: number;
    sort_order: number;
    shop_available: number;
  };
  const productResult = await ctx.env.DB.prepare(
    "SELECT p.id AS id, p.shop_id AS shop_id, p.name AS name, p.price AS price, " +
      "p.image AS image, p.is_available AS is_available, p.sort_order AS sort_order, " +
      "m.is_available AS shop_available " +
      "FROM shop_products p JOIN menu_items m ON m.id = p.shop_id " +
      "ORDER BY m.sort_order ASC, m.id ASC, p.sort_order ASC, p.id ASC",
  ).all<ProductRow>();
  const products = (productResult.results ?? []).map((row) => ({
    id: String(row.id),
    shopId: String(row.shop_id),
    name: String(row.name),
    price: round3(Number(row.price)),
    image: String(row.image),
    available: Boolean(row.is_available) && Boolean(row.shop_available),
    sortOrder: Number(row.sort_order),
  }));

  return jsonResponse(200, { items, addons, products });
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
  const menu = new Map<
    string,
    { name: string; price: number; available: boolean; shopId: string }
  >();
  const menuResult = await ctx.env.DB.prepare(
    "SELECT p.id AS id, p.shop_id AS shop_id, p.name AS name, p.price AS price, " +
      "p.is_available AS is_available, m.is_available AS shop_available " +
      "FROM shop_products p JOIN menu_items m ON m.id = p.shop_id",
  ).all<{
    id: string;
    shop_id: string;
    name: string;
    price: number;
    is_available: number;
    shop_available: number;
  }>();
  for (const row of menuResult.results ?? []) {
    menu.set(String(row.id), {
      name: String(row.name),
      price: round3(Number(row.price)),
      available: Boolean(row.is_available) && Boolean(row.shop_available),
      shopId: String(row.shop_id),
    });
  }

  const addons = new Map<string, { name: string; price: number; available: boolean }>();
  const addonResult = await ctx.env.DB.prepare(
    "SELECT id, name, price, is_available FROM addons",
  ).all<{ id: string; name: string; price: number; is_available: number }>();
  for (const row of addonResult.results ?? []) {
    addons.set(String(row.id), {
      name: String(row.name),
      price: round3(Number(row.price)),
      available: Boolean(row.is_available),
    });
  }

  // Only add-ons linked to the product's shop are allowed on that line.
  const shopAddonResult = await ctx.env.DB.prepare("SELECT shop_id, addon_id FROM shop_addons")
    .all<{ shop_id: string; addon_id: string }>();
  const allowedAddons = new Set<string>();
  for (const row of shopAddonResult.results ?? []) {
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
      if (!allowedAddons.has(`${item.shopId}|${addonId as string}`)) {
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
  let limit = 50;
  if (rawLimit !== null) {
    const trimmed = rawLimit.trim();
    const parsed = /^[0-9]+$/.test(trimmed) ? Number(trimmed) : NaN;
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      throw new ApiError("Limit must be between 1 and 100.", 422);
    }
    limit = parsed;
  }

  const status = ctx.url.searchParams.get("status") ?? "";
  if (status !== "" && !isOrderStatus(status)) {
    throw new ApiError("Unknown order status filter.", 422);
  }

  const where: string[] = [];
  const params: Array<string | number> = [];

  if (user.role === "customer") {
    where.push("o.customer_id = ?");
    params.push(user.id);
  } else if (user.role !== "employee" && user.role !== "admin") {
    throw new ApiError("You do not have permission to do that.", 403);
  }

  if (status !== "") {
    where.push("o.status = ?");
    params.push(status);
  }

  let sql = ORDER_SELECT_SQL;
  if (where.length > 0) sql += " WHERE " + where.join(" AND ");
  sql += " ORDER BY o.created_at DESC, o.id DESC LIMIT ?";
  params.push(limit);

  const result = await ctx.env.DB.prepare(sql)
    .bind(...params)
    .all<OrderRow>();

  return jsonResponse(200, { orders: await hydrateOrders(ctx.env.DB, result.results ?? []) });
}

async function handleUpdateStatus(ctx: Ctx): Promise<Response> {
  requireMethod(ctx.request, "POST");
  requireCsrf(ctx);
  requireRole(ctx, "employee", "admin");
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
    revenue_total: number;
    revenue_today: number;
    orders_today: number;
  };
  const row = await ctx.env.DB.prepare(
    "SELECT " +
      "COUNT(*) AS total_orders, " +
      "COALESCE(SUM(CASE WHEN status IN ('pending','preparing','ready') THEN 1 ELSE 0 END), 0) AS active_orders, " +
      "COALESCE(SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END), 0) AS pending_orders, " +
      "COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_orders, " +
      "COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_orders, " +
      "COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN total_amount ELSE 0 END), 0) AS revenue_total, " +
      "COALESCE(SUM(CASE WHEN status <> 'cancelled' AND substr(created_at, 1, 10) = date('now') THEN total_amount ELSE 0 END), 0) AS revenue_today, " +
      "COALESCE(SUM(CASE WHEN status <> 'cancelled' AND substr(created_at, 1, 10) = date('now') THEN 1 ELSE 0 END), 0) AS orders_today " +
      "FROM orders",
  ).first<StatsRow>();

  const stats = {
    totalOrders: Number(row?.total_orders ?? 0),
    activeOrders: Number(row?.active_orders ?? 0),
    pendingOrders: Number(row?.pending_orders ?? 0),
    completedOrders: Number(row?.completed_orders ?? 0),
    cancelledOrders: Number(row?.cancelled_orders ?? 0),
    revenueTotal: round3(Number(row?.revenue_total ?? 0)),
    revenueToday: round3(Number(row?.revenue_today ?? 0)),
    ordersToday: Number(row?.orders_today ?? 0),
  };

  type CustomerAccountRow = {
    id: number;
    username: string;
    created_at: string;
    order_count: number;
  };
  const customerResult = await ctx.env.DB.prepare(
    "SELECT c.id AS id, c.username AS username, c.created_at AS created_at, COUNT(o.id) AS order_count " +
      "FROM customers c LEFT JOIN orders o ON o.customer_id = c.id " +
      "GROUP BY c.id ORDER BY c.created_at ASC, c.id ASC",
  ).all<CustomerAccountRow>();
  const customers = (customerResult.results ?? []).map((r) => ({
    id: Number(r.id),
    username: String(r.username),
    orderCount: Number(r.order_count),
    createdAt: isoTime(r.created_at),
  }));

  type StaffAccountRow = { id: number; username: string; full_name: string; created_at: string };
  const employeeResult = await ctx.env.DB.prepare(
    "SELECT id, username, full_name, created_at FROM employees ORDER BY id ASC",
  ).all<StaffAccountRow>();
  const employees = (employeeResult.results ?? []).map((r) => ({
    id: Number(r.id),
    username: String(r.username),
    name: String(r.full_name),
    createdAt: isoTime(r.created_at),
  }));

  const adminResult = await ctx.env.DB.prepare(
    "SELECT id, username, full_name, created_at FROM admins ORDER BY id ASC",
  ).all<StaffAccountRow>();
  const admins = (adminResult.results ?? []).map((r) => ({
    id: Number(r.id),
    username: String(r.username),
    name: String(r.full_name),
    createdAt: isoTime(r.created_at),
  }));

  const menuResult = await ctx.env.DB.prepare(
    "SELECT id, name, price, image, is_available FROM menu_items ORDER BY sort_order ASC, id ASC",
  ).all<{ id: string; name: string; price: number; image: string; is_available: number }>();
  const menu = (menuResult.results ?? []).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    price: round3(Number(r.price)),
    image: String(r.image),
    available: Boolean(r.is_available),
  }));

  return jsonResponse(200, {
    stats,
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

  const itemId = bodyString(body, "itemId", 1, 40);
  const available = body.available;
  if (typeof available !== "boolean") {
    throw new ApiError("Available must be true or false.", 422);
  }

  const row = await ctx.env.DB.prepare("SELECT id, name FROM menu_items WHERE id = ? LIMIT 1")
    .bind(itemId)
    .first<{ id: string; name: string }>();
  if (!row) {
    throw new ApiError("Menu item not found.", 404);
  }

  await ctx.env.DB.prepare("UPDATE menu_items SET is_available = ? WHERE id = ?")
    .bind(available ? 1 : 0, itemId)
    .run();

  return jsonResponse(200, {
    item: { id: String(row.id), name: String(row.name), available },
  });
}
