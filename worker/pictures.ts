// Student identity pictures from mukschool.com (mirrors backend/src/student_picture.php).
//
// A customer username is accepted only when a real image exists at
//   <STUDENT_PICTURE_BASE>/<username>.<ext>   (jpg, jpeg, png, webp, gif, bmp; any case)
//
// The Worker never downloads or stores picture bytes:
//   - A probe reads only the first bytes (Range request, then the stream is
//     cancelled) and checks the magic numbers, capped at 6 s.
//   - The resolved extension is saved in the Workers Cache API so later logins
//     do not probe the school host again.
//   - /api/avatar.php redirects the browser to the school URL. The browser
//     loads the picture straight from the web and keeps it in its HTTP cache.

import { ApiError } from "./http";
import type { Env } from "./types";

export type Picture = {
  ext: string;
};

export const DEFAULT_PICTURE_BASE = "https://mukschool.com/ckstudent/fileupload/";

const PROBE_BYTES = 64; // enough for every magic number below
const PICTURE_CACHE_SECONDS = 24 * 60 * 60;
const EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif", "bmp", "JPG", "JPEG", "PNG", "WEBP", "GIF", "BMP"];
const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

export function usernameIsValid(username: string): boolean {
  return (
    /^[A-Za-z0-9][A-Za-z0-9._-]{0,49}$/.test(username) &&
    !username.includes("..") &&
    !username.endsWith(".")
  );
}

export function pictureBase(env: Env): string {
  const raw = (env.STUDENT_PICTURE_BASE ?? "").trim();
  const base = raw === "" ? DEFAULT_PICTURE_BASE : raw;
  return base.replace(/\/+$/, "") + "/";
}

/** Public school URL of a student picture. */
export function studentPictureUrl(env: Env, username: string, ext: string): string {
  const safeExt = ext.replace(/[^A-Za-z0-9]/g, "");
  return pictureBase(env) + encodeURIComponent(username) + "." + safeExt;
}

/** Image type from the file's magic bytes; null for anything else (HTML, empty, ...). */
export function detectImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.subarray(start, end));
  if (bytes.length >= 6) {
    const head = ascii(0, 6);
    if (head === "GIF87a" || head === "GIF89a") return "image/gif";
  }
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
    return "image/webp";
  }
  if (bytes.length >= 2 && bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return "image/bmp";
  }
  return null;
}

/** Read at most `limit` bytes, then stop the download (never the whole picture). */
async function readHead(response: Response, limit: number): Promise<Uint8Array> {
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      const piece = value.byteLength > limit - total ? value.subarray(0, limit - total) : value;
      chunks.push(piece);
      total += piece.byteLength;
    }
  } catch {
    // Keep whatever arrived; the caller checks the magic numbers.
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function probeOne(env: Env, username: string, ext: string): Promise<Picture | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const response = await fetch(studentPictureUrl(env, username, ext), {
      method: "GET",
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        Range: `bytes=0-${PROBE_BYTES - 1}`,
      },
      redirect: "follow",
      signal: controller.signal,
    });
    if (response.status !== 200 && response.status !== 206) {
      if (response.body) await response.body.cancel().catch(() => undefined);
      return null;
    }
    const head = await readHead(response, PROBE_BYTES);
    return detectImageMime(head) ? { ext } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Probe every extension in parallel and keep the first valid image in preference order. */
export async function fetchRemotePicture(
  env: Env,
  username: string,
  extensions?: string[],
): Promise<Picture | null> {
  if (!usernameIsValid(username)) return null;
  const candidates = extensions && extensions.length > 0 ? extensions : EXTENSIONS;
  if (candidates.length === 0) return null;
  const results = await Promise.all(candidates.map((ext) => probeOne(env, username, ext)));
  for (const result of results) {
    if (result) return result;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Cache API storage: the resolved picture lookup (not the picture bytes)
// ---------------------------------------------------------------------------
function cacheKey(origin: string, username: string): Request {
  return new Request(`${origin}/__avatar-cache/${encodeURIComponent(username.toLowerCase())}`, {
    method: "GET",
  });
}

export async function loadCachedPicture(origin: string, username: string): Promise<Picture | null> {
  try {
    const response = await caches.default.match(cacheKey(origin, username));
    if (!response) return null;
    const data = (await response.json()) as Partial<Picture> | null;
    if (!data || typeof data.ext !== "string" || data.ext === "") return null;
    return { ext: data.ext };
  } catch {
    return null;
  }
}

export async function storeCachedPicture(
  origin: string,
  username: string,
  picture: Picture,
): Promise<void> {
  try {
    await caches.default.put(
      cacheKey(origin, username),
      new Response(JSON.stringify(picture), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": `public, max-age=${PICTURE_CACHE_SECONDS}`,
        },
      }),
    );
  } catch {
    // Cache storage is best-effort; the remote host stays the source of truth.
  }
}

/** Verify the username has a real school picture; remember its extension and throw on failure. */
export async function requireStudentPicture(
  env: Env,
  origin: string,
  username: string,
  failureStatus: number,
): Promise<Picture> {
  const cached = await loadCachedPicture(origin, username);
  if (cached) return cached;
  const picture = await fetchRemotePicture(env, username);
  if (!picture) {
    throw new ApiError(
      "That username was not found in the school student records (no school picture could be fetched).",
      failureStatus,
    );
  }
  await storeCachedPicture(origin, username, picture);
  return picture;
}
