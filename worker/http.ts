// Small HTTP helpers shared by every API endpoint (mirrors backend/src/bootstrap.php).

export class ApiError extends Error {
  status: number;
  headers?: Record<string, string>;

  constructor(message: string, status = 400, headers?: Record<string, string>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.headers = headers;
  }
}

export function jsonResponse(
  status: number,
  payload: unknown,
  headers?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

export function requireMethod(request: Request, expected: "GET" | "POST"): void {
  const actual = request.method.toUpperCase();
  if (actual !== expected) {
    throw new ApiError("Method not allowed.", 405, { Allow: expected });
  }
}

/** Parse the JSON request body. Empty or non-object bodies return 400 like the PHP API. */
export async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  const raw = await request.text();
  if (raw.trim() === "") {
    throw new ApiError("Request body is required.", 400);
  }
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new ApiError("Request body must be a JSON object.", 400);
  }
  if (data === null || typeof data !== "object") {
    throw new ApiError("Request body must be a JSON object.", 400);
  }
  return data as Record<string, unknown>;
}

/** Trimmed string field with length limits (PHP's body_string helper). */
export function bodyString(
  body: Record<string, unknown>,
  key: string,
  min = 0,
  max = 255,
): string {
  const value = body[key];
  const label = key.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  if (typeof value !== "string") {
    throw new ApiError(`${label} is required.`, 422);
  }
  const trimmed = value.trim();
  const length = [...trimmed].length;
  if (length < min) {
    throw new ApiError(`${label} is required.`, 422);
  }
  if (length > max) {
    throw new ApiError(`${label} is too long.`, 422);
  }
  return trimmed;
}

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function utf8Length(value: string): number {
  return new TextEncoder().encode(value).length;
}

/** Round to 3 decimals (money rule of the canteen) without float dust. */
export function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Current UTC time in the ISO-8601 second format stored in D1. */
export function isoNow(date = new Date()): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** Normalise a stored timestamp to `YYYY-MM-DDTHH:MM:SSZ`. */
export function isoTime(value: unknown): string {
  const text = String(value ?? "");
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(text)) return text;
  const date = new Date(text.includes("T") ? text : text.replace(" ", "T") + "Z");
  if (Number.isNaN(date.getTime())) return text;
  return isoNow(date);
}

export function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}
