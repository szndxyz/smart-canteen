# AGENTS.md — Smart Canteen

## Project overview

Smart Canteen is a canteen ordering app with one React frontend and two
interchangeable backends that expose the same `/api/*.php` JSON API:

- `frontend/` — React 18 + TypeScript + Vite SPA. Mobile-first 430×932 Figma
  frame, light/dark theme, customer flow and staff portal (`#staff`).
- `worker/` — **Cloudflare Workers backend (the hosting target)**. TypeScript
  Worker + D1 (SQLite) + Web Crypto. Static files come from `frontend/dist`
  through the `ASSETS` binding (`wrangler.jsonc`).
- `backend/` — PHP 8 + MySQL backend (kept for the local XAMPP flow).
- `database/d1_schema.sql` — D1 schema + seed (Workers).
- `database/schema.sql` — MySQL schema + seed (PHP).
- One origin serves both UI and `/api`; cookie sessions (`CANTEEN_SESSID`),
  CSRF token in `X-CSRF-Token`.

## Run and build

Bun lives at `$FREEBUFF_BUN` in this desktop environment.

- Install deps: `bun install` in the repo root and in `frontend/`.
- Build frontend: `bun run build` (runs `tsc -b && vite build` -> `frontend/dist`).
- Typecheck Worker: `bun run typecheck` (`tsc -p tsconfig.worker.json`).
- Local Workers dev: `bun run db:local` then
  `bun run dev` (wrangler dev on http://127.0.0.1:8787, local D1 in `.wrangler/`).
  Add `-- --var STUDENT_PICTURE_BASE:http://127.0.0.1:8090/` to use the fixture
  picture host (`tests/mock_picture_server.py`).

## Deploy to Cloudflare Workers

1. `bunx wrangler login` (or set `CLOUDFLARE_API_TOKEN`). Wrangler must be
   authenticated; `wrangler whoami` confirms it.
2. First time only: `bunx wrangler d1 create smart-canteen-db` and put the
   printed `database_id` into `wrangler.jsonc` (it is already set for the
   `smart-canteen` Worker).
3. Import the schema into the remote D1 (drops and recreates every table):
   `bun run db:remote`.
4. Deploy: `bun run deploy` (= build + `wrangler deploy`). This uploads
   `worker/index.ts` and `frontend/dist`.
5. Check the result: `GET https://smart-canteen.mukschool.workers.dev/api/menu.php`
   returns the catalog JSON.

`wrangler deploy --dry-run` shows the bundle and bindings without uploading.

## Key files

- `wrangler.jsonc` — Worker name, `main: worker/index.ts`, D1 binding `DB`
  (`smart-canteen-db`), `ASSETS` -> `./frontend/dist`, `STUDENT_PICTURE_BASE` var.
- `worker/index.ts` — all API routes (auth, avatar, menu, orders, admin).
- `worker/session.ts`, `worker/http.ts`, `worker/orders.ts`,
  `worker/pictures.ts`, `worker/password.ts`, `worker/types.ts`.
- `database/d1_schema.sql` — drops/creates/seeds `admins`, `employees`,
  `customers`, `menu_items` (10 shops), `addons` (12), `shop_products` (30),
  `shop_addons` (per-shop add-ons), `orders`, `order_items`, `bills`, `sessions`.
- `database/d1_shops_migration.sql` — additive migration (no drops) for a DB
  that already has data; adds `shop_products` + `shop_addons` and seeds them.
- `frontend/src/App.tsx` — routing, auth state, theme, stage fit (landscape).
- `frontend/src/screens/Login.tsx` — customer login (student number only, no
  staff portal button).
- `frontend/src/screens/Home.tsx` — 10 shop tiles.
- `frontend/src/screens/Shop.tsx` — shop detail page: lists a shop's products.
- `frontend/src/screens/Product.tsx` — product page; toppings / side options
  are filtered to the product's shop.
- `frontend/src/shops.ts` — shop categories.
- `frontend/src/screens/StaffPortal.tsx` — employee queue + admin dashboard.
- `frontend/src/components/glass/*` — Liquid Glass components from freedesignmd.
- `frontend/src/components/SwipeToast.jsx` + `SwipeToast.css` — React Bits
  SwipeToast (needs `motion`, `@hugeicons/react`, `@hugeicons/core-free-icons`);
  `Toast.tsx` wraps it for app toasts. It closes by swipe down, the close
  cross, Escape, or when its fuse runs out, then calls `onClose`.
- `frontend/src/styles.css`, `extras.css` — styling.
- `frontend/index.html` — viewport, theme-color, initial theme script.

## Conventions

- TypeScript strict, no unused locals/params.
- Use relative imports within `frontend/src`.
- Dev servers bind to 127.0.0.1, never 0.0.0.0.
- Keep the 430×932 frame upright and contain-fit on every screen (PC, tablet, phone). Do not rotate the frame
  sideways; on tablets/PCs a window that is taller than wide shows the OrientationLock notice instead.
- Theme changes must update `meta[name="theme-color"]`, `color-scheme`, and root
  background (Safari fix).
- Do not reintroduce the staff/admin portal button on the login page; staff
  access is via `#staff`.
- `/api/menu.php` returns `items` (shops), `addons` (each with `shopIds`) and
  `products` (each with `shopId`). Order lines use a product id as `itemId`.
- `orders/create.php` only accepts add-ons linked to the product's shop in
  `shop_addons` and rejects products whose shop is sold out.
- Keep the PHP and Worker APIs in sync when an endpoint changes; the SPA only
  talks to `/api/*.php` on the same origin. The PHP backend has not been ported
  to the shop-products model yet; the Workers/D1 build is the hosting target.

## Notes for AI agents

- Staff portal is reachable by hash `#staff`, not by a login-page button.
- Customer usernames are student numbers verified against the school picture
  host (`https://mukschool.com/ckstudent/fileupload/<username>.<ext>`) before
  account access; there is no customer password.
- Staff accounts use username + password; D1 stores PBKDF2-SHA256 hashes
  (`ravi / employee123`, `sumintra / sumintrakraisin` are seed logins).
- Money uses 3 decimals in DB, displayed with 2 decimals.
- Run `bun run typecheck` and `bun run build` after changes.
