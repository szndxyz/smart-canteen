// Cloudflare Workers bindings for Smart Canteen.
export interface Env {
  /** D1 database (canteen tables + sessions). */
  DB: D1Database;
  /** Static assets: the built React SPA from frontend/dist. */
  ASSETS: Fetcher;
  /** Optional override for the school picture host (tests use a local mock). */
  STUDENT_PICTURE_BASE?: string;
}
