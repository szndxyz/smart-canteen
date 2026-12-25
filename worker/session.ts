// Server-side sessions + CSRF tokens, stored in D1 (replaces PHP sessions).
// Cookie: CANTEEN_SESSID (HttpOnly, SameSite=Lax, Secure on HTTPS).

import { ApiError, randomHex, safeEqual } from "./http";
import type { Env } from "./types";

export type Role = "customer" | "employee" | "admin";

export type SessionUser = {
  id: number;
  role: Role;
  username: string;
  name: string;
};

export type Ctx = {
  env: Env;
  request: Request;
  url: URL;
  origin: string;
  exec: ExecutionContext;
  sessionId: string;
  csrf: string;
  user: SessionUser | null;
  setCookie: string | null;
};

type SessionRow = {
  id: string;
  user_json: string | null;
  csrf_token: string;
  expires_at: number;
};

export const SESSION_COOKIE = "CANTEEN_SESSID";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    const raw = part.slice(index + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(raw);
    } catch {
      out[key] = raw;
    }
  }
  return out;
}

function cookieValue(id: string, secure: boolean, clear = false): string {
  const parts = [`${SESSION_COOKIE}=${clear ? "" : id}`, "Path=/", "HttpOnly", "SameSite=Lax"];
  if (secure) parts.push("Secure");
  if (clear) {
    parts.push("Max-Age=0", "Expires=Thu, 01 Jan 1970 00:00:00 GMT");
  }
  return parts.join("; ");
}

function parseUser(json: string | null): SessionUser | null {
  if (!json) return null;
  try {
    const data = JSON.parse(json) as Partial<SessionUser> | null;
    if (!data || typeof data !== "object") return null;
    if (data.role !== "customer" && data.role !== "employee" && data.role !== "admin") {
      return null;
    }
    return {
      id: Number(data.id),
      role: data.role,
      username: String(data.username ?? ""),
      name: String(data.name ?? ""),
    };
  } catch {
    return null;
  }
}

async function insertSession(
  env: Env,
  id: string,
  user: SessionUser | null,
  csrf: string,
): Promise<void> {
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO sessions (id, user_json, csrf_token, created_at, expires_at) VALUES (?, ?, ?, ?, ?)",
  )
    .bind(id, user ? JSON.stringify(user) : null, csrf, now, now + SESSION_TTL_MS)
    .run();
}

/** Load the session cookie, or create a new anonymous session + CSRF token. */
export async function loadCtx(
  request: Request,
  env: Env,
  exec: ExecutionContext,
): Promise<Ctx> {
  const url = new URL(request.url);
  const secure = url.protocol === "https:";
  const cookies = parseCookies(request.headers.get("Cookie"));
  const cookieId = cookies[SESSION_COOKIE] ?? "";

  let row: SessionRow | null = null;
  if (cookieId) {
    row = await env.DB.prepare(
      "SELECT id, user_json, csrf_token, expires_at FROM sessions WHERE id = ?",
    )
      .bind(cookieId)
      .first<SessionRow>();
    if (row && Number(row.expires_at) <= Date.now()) {
      await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(cookieId).run();
      row = null;
    }
  }

  const ctx: Ctx = {
    env,
    request,
    url,
    origin: url.origin,
    exec,
    sessionId: "",
    csrf: "",
    user: null,
    setCookie: null,
  };

  if (row) {
    ctx.sessionId = row.id;
    ctx.csrf = row.csrf_token;
    ctx.user = parseUser(row.user_json);
    return ctx;
  }

  // New anonymous session (the SPA needs the CSRF token before it can POST).
  ctx.sessionId = randomHex(16);
  ctx.csrf = randomHex(32);
  ctx.setCookie = cookieValue(ctx.sessionId, secure);
  await insertSession(env, ctx.sessionId, null, ctx.csrf);

  // Occasionally clear expired sessions in the background.
  if (Math.random() < 0.05) {
    exec.waitUntil(
      env.DB.prepare("DELETE FROM sessions WHERE expires_at < ?")
        .bind(Date.now())
        .run()
        .catch(() => undefined),
    );
  }
  return ctx;
}

/** Regenerate the session id + CSRF token and attach the signed-in user. */
export async function loginSession(ctx: Ctx, user: SessionUser): Promise<void> {
  const oldId = ctx.sessionId;
  const newId = randomHex(16);
  const csrf = randomHex(32);
  if (oldId) {
    await ctx.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(oldId).run();
  }
  await insertSession(ctx.env, newId, user, csrf);
  ctx.sessionId = newId;
  ctx.csrf = csrf;
  ctx.user = user;
  ctx.setCookie = cookieValue(newId, ctx.url.protocol === "https:");
}

/** Destroy the current session and expire the cookie. */
export async function destroySession(ctx: Ctx): Promise<void> {
  if (ctx.sessionId) {
    await ctx.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(ctx.sessionId).run();
  }
  ctx.user = null;
  ctx.setCookie = cookieValue("", ctx.url.protocol === "https:", true);
}

export function requireUser(ctx: Ctx): SessionUser {
  if (!ctx.user) throw new ApiError("You need to sign in to continue.", 401);
  return ctx.user;
}

export function requireRole(ctx: Ctx, ...roles: Role[]): SessionUser {
  const user = requireUser(ctx);
  if (!roles.includes(user.role)) {
    throw new ApiError("You do not have permission to do that.", 403);
  }
  return user;
}

export function requireCsrf(ctx: Ctx): void {
  const sent = ctx.request.headers.get("X-CSRF-Token") ?? "";
  if (!sent || !safeEqual(sent, ctx.csrf)) {
    throw new ApiError(
      "Your session token is missing or expired. Refresh the page and try again.",
      419,
    );
  }
}

export function customerAvatarUrl(username: string): string {
  return `/api/avatar.php?username=${encodeURIComponent(username)}`;
}

export function publicUser(user: SessionUser): {
  id: number;
  role: Role;
  username: string;
  name: string;
  avatar: string | null;
} {
  return {
    id: user.id,
    role: user.role,
    username: user.username,
    name: user.name,
    avatar: user.role === "customer" ? customerAvatarUrl(user.username) : null,
  };
}
