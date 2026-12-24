# Smart Canteen — integrated ordering platform

A working canteen system that pairs **szndxyz's React/Vite customer app** (the pixel-faithful Figma mobile flow) with a **PHP 8 / MySQL backend** derived from **SuryaVamsi-P's role-based canteen platform**. Customers register and sign in with only a school username and password; the backend checks the username against student pictures on `mukschool.com` before accepting it, then shows that fetched picture in the Home name pill and Profile. Customers order from the phone-shaped app; employees run the kitchen queue; admins watch sales and switch menu items on or off — all against one persisted database of accounts, orders, order lines and bills.

| Customer flow | Staff portal |
|---|---|
| ![Home menu](tests/screenshots/02-home.png) | ![Admin overview](tests/screenshots/12-admin-desktop-overview.png) |
| ![Order success](tests/screenshots/06-order-success.png) | ![Employee queue](tests/screenshots/09-employee-queue.png) |
| ![Profile with orders](tests/screenshots/07-profile-orders.png) | ![Menu availability](tests/screenshots/14-admin-menu-toggle.png) |

More screens in [`tests/screenshots/`](tests/screenshots) (login, product with add-ons, cart, dark mode, mobile staff layout, sold-out state).

---

## 1. What was built

This workspace merges two upstream projects that never talked to each other:

- **Frontend lineage — [szndxyz/smart-canteen](https://github.com/szndxyz/smart-canteen)**: React 18 + Vite SPA, exact 430×932 Figma frame (`Login → Home → Search → Product → Payment → Popup → Profile`), light/dark theme, hold-to-confirm logout, all art/fonts. Upstream only kept state in `localStorage` and had no backend.
- **Backend lineage — [SuryaVamsi-P/Smart-Canteen-Management-Platform](https://github.com/SuryaVamsi-P/Smart-Canteen-Management-Platform)**: PHP + MySQL canteen concept with `customers` / `employees` / `admins` roles, role-based login sessions and a `bills` ledger. Upstream was a scaffold (placeholder dashboards, plaintext passwords, client-trusted totals, no real order handling).

Both originals are preserved untouched under `sources/` for reference. The working merge lives in `frontend/`, `backend/` and `database/`.

### At a glance

| | |
|---|---|
| Customer app | `http://127.0.0.1:8080/` |
| Staff portal (employee + admin) | `http://127.0.0.1:8080/#staff` |
| Stack | React 18, TypeScript, Vite 8 · PHP 8 (mysqli) · MySQL 8 / MariaDB 10.4+ |
| Serving model | One origin: PHP serves the built SPA **and** `/api` (no CORS, cookie sessions) |
| Auth | PHP sessions (`CANTEEN_SESSID`, HttpOnly, SameSite=Lax) + `password_hash` bcrypt + per-session CSRF token |
| Customer identity | Username + password only; username verified against `mukschool.com/ckstudent/fileupload/<username>.<ext>` (jpg/jpeg/png/gif/webp/bmp) before account access |
| Demo data | 8 menu items, 12 add-ons, 1 employee, 1 admin, 0 customer accounts, 0 orders (customers self-register with a real school username) |

---

## 2. Lineage — what came from where

| Layer | Upstream source | What ships here |
|---|---|---|
| Figma screen geometry, assets, fonts, theme | szndxyz (`frontend/public/figma`, `fonts`, `styles.css`, `screen/*` layout) | Kept visually intact; `extras.css` layers API states and the staff portal on top |
| Screen flow & components | szndxyz (`App.tsx`, `HoldToConfirmButton`, `ThemeToggle`, fuzzy search) | Same flow, now backed by real API calls and session state |
| Account model + roles | SuryaVamsi (`admins`, `employees`, `customers`, `$_SESSION['admin'/'employee'/'customer']`) | Same tables/roles, expanded with bcrypt hashes; staff keep full names, customers are username-only with a verified school picture; session keeps both the Surya role markers and a canonical `user` record |
| Billing ledger | SuryaVamsi `PHP/bill_logic.php` + `bills` table | Every placed order writes an immutable `bills` row in the same DB transaction |
| Login / register / logout flows | SuryaVamsi PHP login files | Rebuilt as JSON endpoints under `/api/auth/*` with validation, hashing, CSRF and session regeneration |
| Role dashboards | SuryaVamsi placeholder dashboards | Real React **staff portal** (`#staff`): kitchen queue for employees, stats + menu availability + accounts for admins |
| Order handling | *Not implemented upstream* | New normalized `orders` + `order_items` + `menu_items` + `addons` tables, server-side pricing, workflow state machine |
| Customer identity check | *Not implemented upstream* | Username-only customers verified against `mukschool.com/ckstudent/fileupload/<username>.<ext>`; fetched picture cached and shown in the Home name pill + Profile |

---

## 3. Architecture

```
                         ┌──────────────────────── browser (same origin) ───────────────────────┐
                         │                                                                       │
  Customer app (mobile frame)                         Staff portal (#staff, employee/admin)       │
  #  Login · Home · Search · Product · Payment         #  Login · Order queue · Stats · Menu        │
  #  Popup · Profile                                  #  Accounts · Theme toggle                   │
                         │  src/api.ts — fetch wrapper: keeps X-CSRF-Token, retries once on 419   │
                         └───────────────────────────────────┬───────────────────────────────────┘
                                                             │  /api/*.php  (JSON, credentials: same-origin)
                                                             ▼
                         ┌──────────────────────── PHP 8 built-in server / Apache ─────────────────┐
                         │  backend/public/  →  index.html + assets/ (built SPA)                   │
                         │  backend/public/api/  →  thin JSON endpoints                            │
                         │  backend/src/bootstrap.php  →  session, CSRF, auth guards, errors       │
                         │  backend/src/student_picture.php → mukschool.com picture probe + cache  │
                         │  backend/src/orders.php     →  order hydration + workflow rules         │
                         │  backend/storage/avatars/   →  cached student pictures                  │
                         └───────────────────────────────────┬───────────────────────────────────┘
                                                             │  mysqli prepared statements
                                                             ▼
                         ┌──────────────────────── MySQL 8 / MariaDB ─────────────────────────────┐
                         │  canteen_db: admins · employees · customers(username, picture_ext)      │
                         │              menu_items · addons · orders · order_items · bills         │
                         └────────────────────────────────────────────────────────────────────────┘
```

The backend also makes outbound HTTPS requests to the school picture host (`https://mukschool.com/ckstudent/fileupload/...`) during customer login and registration; it is the only external dependency at runtime.

**Development mode:** Vite on `:5173` proxies `/api` to PHP on `:8000` (see `frontend/vite.config.ts`). **Default mode:** `scripts/build.ps1` copies `frontend/dist` into `backend/public`, and one PHP server on `:8080` serves both.

### Request security model

1. `GET /api/auth/me.php` starts the session and returns the current CSRF token in the `X-CSRF-Token` response header (every API response carries it).
2. Every `POST` must echo that token in the `X-CSRF-Token` request header, or it gets `419`.
3. `login` / `register` regenerate the session id and rotate the CSRF token; the new token is returned in the same response header.
4. The client (`src/api.ts`) captures the header on every response, retries a `419` once with a fresh token, and drops its cached token on logout (the server destroyed the session).
5. Passwords are stored only as bcrypt hashes (`password_hash` / `password_verify`). JSON errors never include hashes or stack traces.
6. Staff roles (employee/admin) sign in with `username` + password as before. Normal customers are checked against the school picture server first (below).

### Customer identity check (username only)

Normal customers have **only a username and password** — no full name, student ID or other profile field exists in the schema, registration form, API payload, Home pill or Profile. Both customer login and registration run the same verification before touching an account:

1. Validate the username characters (`A-Z a-z 0-9 . _ -`, 1–50 chars, no `..`).
2. Probe `https://mukschool.com/ckstudent/fileupload/<username>.<ext>` in parallel for `jpg`, `jpeg`, `png`, `gif`, `webp`, `bmp` (lower- and uppercase). Each request has a short timeout, follows at most two redirects, and caps the body at 6 MB.
3. Accept only **HTTP 200** with bytes `getimagesizefromstring()` recognises as a real image of an allowed type. 404s, HTML error pages, empty files, Cloudflare/challenge pages, over-size bodies and non-image bytes all count as "nothing was fetched".
4. If no format yields a picture: registration returns `422` and login returns `401` with "That username was not found in the school student records…"; no row is created and no session starts. If a picture is found, the extension is stored in `customers.picture_ext`, the bytes are cached under `backend/storage/avatars/` and the customer proceeds to the normal password check.
5. `GET /api/avatar.php?username=<username>` serves the cached picture with its real `image/*` Content-Type. `User.avatar` carries that URL, so the Home `.name-pill` and the Profile `.avatar` display the fetched school picture. Missing/traversal usernames return `404`.
6. Staff accounts (`employees`, `admins`) keep their full names and are not picture-checked.

The picture base URL defaults to the real school host. Set `STUDENT_PICTURE_BASE` (or start with `scripts\start.ps1 -PictureBase <url>`) to use local fixture pictures for offline tests/demos.

---

## 4. Features

### Customer app — `http://127.0.0.1:8080/`

- **Login / registration** on the Figma login card: username + password only (registration has no full-name field), 8–72 char password, inline validation and API errors, link to the staff portal. The backend verifies every customer username against the school picture server first; usernames with no school picture are rejected as not real.
- **Home** loads the live catalog from `GET /api/menu.php`: 8 tiles with DB names/prices, loading spinner, error + retry state, sold-out tiles disabled with badge. The top-left name pill shows the customer's username and the school picture fetched at login/registration (with an initial fallback if the image fails).
- **Search** uses the upstream fuzzy matcher against live items and highlights matched letters.
- **Product** keeps the exact topping/side card geometry; names and prices come from the DB; portion stepper 1–99; live line total; add-on cards are real toggle buttons.
- **Cart & Payment**: server-priced cart persisted per browser (`sc2_cart`), item rows with add-ons, quantity steppers, remove, total, "Placing order…" state, inline errors. A sold-out conflict (`409`) refreshes the catalog and reconciles the cart automatically.
- **Success popup** shows the real order code (e.g. `SC-20261224-A98EBF`) and DB total; "Go Back" clears the cart.
- **Profile** shows the fetched school picture in the 139 px avatar frame, greets the customer by username (`Student account · @username`), lists the five most recent orders with live status badges and totals, has refresh and empty/error states, and the upstream hold-1.6s-to-logout button.
- **Theme** light/dark persists in `localStorage`; frame stays 430×932 contain-fit at every viewport.

### Staff portal — `http://127.0.0.1:8080/#staff`

- **Role switch** (Employee / Admin) with the same session/CSRF backend; entering the portal while a customer is signed in explains that signing in switches the browser session.
- **Order queue** (employees + admins): all orders newest first, status filter pills with counts, order cards showing code, time, customer, lines with add-ons, total; workflow buttons driven by the state machine (`Start preparing`, `Mark ready`, `Complete order`, `Cancel` with confirm); auto-refresh every 8 s while the tab is visible plus manual refresh.
- **Admin overview**: today's order value, total order value (non-cancelled), live queue size, customer/account counts.
- **Menu availability** (admin): toggle each item between Available / Sold out; the customer catalog and ordering API enforce it immediately.
- **Accounts** (admin): customers shown by `@username` with order counts, employees and admins with their full names.
- Responsive desktop (two-column) and mobile layouts, dark mode, skeleton loaders, inline errors with retry.

---

## 5. Demo accounts

### Staff (seeded in `database/schema.sql`)

| Role | Username | Password | Where |
|---|---|---|---|
| Employee | `ravi` | `employee123` | Staff portal (`/#staff`, Employee tab) |
| Admin | `admin` | `admin123` | Staff portal (`/#staff`, Admin tab) |

Staff accounts keep their full names (`Ravi Kumar`, `Canteen Administrator`) and are not picture-checked. There is no staff self-registration.

### Customers (not seeded — verified against school pictures)

Normal customers have **only a username and a password**, and none are pre-seeded because a customer username is only accepted when a picture exists at `https://mukschool.com/ckstudent/fileupload/<username>.<ext>` (jpg/jpeg/png/gif/webp/bmp). To use the customer app, open `http://127.0.0.1:8080/`, choose **Create an account**, and register a real school username that has a picture on that server with a password of at least 8 characters. Signing in later with the same username/password re-checks the picture first. Names such as `sophia` or `liam` are not preloaded because there is no guarantee their pictures exist on the real school host.

For **offline tests/demos**, bundled fixture pictures live in `tests/fixtures/pictures/` and can be served by the mock picture host:

| Fixture username | Picture file | Notes |
|---|---|---|
| `sophia` | `sophia.png` (180×180 PNG) | used by API smoke + browser E2E |
| `liam` | `liam.jpg` (180×180 JPEG) | used by API smoke + browser E2E |
| `smoke_student` | `smoke_student.png` (180×180 PNG) | used by API smoke |

```bat
:: terminal 1 — local picture host on http://127.0.0.1:8090/
python tests\mock_picture_server.py --port 8090

:: terminal 2 — app pointed at the fixture host instead of the real school
powershell -ExecutionPolicy Bypass -File scripts\start.ps1 -NoOpen -PictureBase http://127.0.0.1:8090/
```

Then register `sophia`, `liam` or `smoke_student` in the app with any ≥8-character password, or sign in after registering. Any other username (e.g. `ghost_student`) returns 404 for every picture format and is rejected as not real.

Seed menu: Cheeseburger Wendy's Burger $8.245, Crispy French Fries $3.50, Coleslaw $2.90, Garden Salad $4.20, Onion Rings $3.80, Mozzarella Sticks $4.60, Cheese Bites $3.20, Bacon Bites $4.80. Add-ons: 7 toppings at $0.50 (Tomato, Onions, Pickles, Bacons, Cheese, Mushroom, Avocado) and 5 side options at $1.00 (Fries, Coleslaw, Salad, Onion, Mozzarella).

---

## 6. Run it

### Prerequisites

- **Windows** with **PHP 8.0+** and **MySQL 8 / MariaDB 10.4+** (XAMPP defaults: `C:\xampp\php\php.exe`, `C:\xampp\mysql\bin\mysql.exe`, root with no password).
- **Node.js 22 LTS** for building the frontend. This workspace already contains a portable Node 22.24.0 in `tools/node-v22.24.0-win-x64`; the scripts use it automatically if present.
- Optional: Python 3.10+ with `requests` for tests, `playwright` for browser E2E.

### One-command start (recommended)

Double-click or run:

```bat
scripts\start.cmd
```

`start.ps1` will:

1. Start MySQL from XAMPP if port 3306 is not listening (`mysqld.exe --defaults-file=... --console`).
2. Import `database/schema.sql` on first run (or when `-ResetDb` is passed) — **this drops and recreates all canteen tables**.
3. Build the frontend (`scripts/build.ps1`) and copy it into `backend/public`.
4. Start PHP's built-in server on `http://127.0.0.1:8080` serving both the SPA and `/api`.
5. Verify `GET /api/menu.php` and open the browser.

Useful flags:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start.ps1 -Port 8080 -NoOpen -NoBuild
powershell -ExecutionPolicy Bypass -File scripts\start.ps1 -ResetDb        # fresh demo data (destructive)
powershell -ExecutionPolicy Bypass -File scripts\start.ps1 -PictureBase http://127.0.0.1:8090/ -NoOpen  # offline fixture pictures
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1                 # import schema + build only
powershell -ExecutionPolicy Bypass -File scripts\build.ps1 -Clean          # npm ci + rebuild + copy
```

`.cmd` wrappers (`scripts\start.cmd`, `scripts\setup.cmd`, `scripts\build.cmd`) bypass PowerShell execution-policy friction. Server logs go to `logs\php.log` (and `logs\mysql.log` when MySQL was started by the script). If `-PictureBase` is omitted, customer verification calls the real `https://mukschool.com/ckstudent/fileupload/` host.

### Manual start

```bat
:: 1. Start MySQL (for example from the XAMPP Control Panel), then import the schema:
"C:\xampp\mysql\bin\mysql.exe" -u root --default-character-set=utf8mb4 < database\schema.sql

:: 2. Build the SPA and copy it next to the API:
scripts\build.cmd

:: 3. Serve the whole app on one port:
"C:\xampp\php\php.exe" -S 127.0.0.1:8080 -t backend\public
```

On Linux/macOS the same steps work with `php -S 127.0.0.1:8080 -t backend/public`, `mysql -u root < database/schema.sql`, and `cd frontend && npm ci && npm run build && cp -r dist/* ../backend/public/` (make sure `backend/public/api` is preserved).

### Frontend dev mode (hot reload)

```bat
:: terminal 1 — API only on :8000
"C:\xampp\php\php.exe" -S 127.0.0.1:8000 -t backend\public

:: terminal 2 — Vite on :5173, proxies /api -> 127.0.0.1:8000
cd frontend
npm run dev
```

### Configuration

| Setting | Default | Env var / flag |
|---|---|---|
| DB host / port / name / user / password | `127.0.0.1` · `3306` · `canteen_db` · `root` · *(empty)* | `CANTEEN_DB_HOST`, `CANTEEN_DB_PORT`, `CANTEEN_DB_NAME`, `CANTEEN_DB_USER`, `CANTEEN_DB_PASS` |
| PHP binary | `C:\xampp\php\php.exe`, then `php.exe` on PATH | `PHP_BIN` |
| MySQL client / server | XAMPP paths, then PATH | `MYSQL_BIN`, `MYSQLD_BIN`, `MYSQLD_INI` |
| HTTP port (built app) | `8080` | `scripts\start.ps1 -Port <n>` |
| School picture host base | `https://mukschool.com/ckstudent/fileupload/` | `STUDENT_PICTURE_BASE` env var, or `scripts\start.ps1 -PictureBase <url>` |
| Picture cache directory | `backend/storage/avatars/` (gitignored) | fixed relative to `backend/src` |
| Vite dev API target | `http://127.0.0.1:8000` | edit `frontend/vite.config.ts` |
| Smoke test API base | `http://127.0.0.1:8080` | `SMOKE_BASE` |
| E2E browser base | `http://127.0.0.1:8080/` | `E2E_BASE` |

### Hosting with Apache / XAMPP

Point a virtual host's `DocumentRoot` at `backend/public` (or use `php -S` behind a process manager). The SPA references assets, `/figma/*`, `/fonts/*` and `/api/*` from the **server root**, so serve it at a domain root rather than a subfolder — or change `base` in `vite.config.ts` and the API paths and rebuild. PHP's built-in server is single-threaded; it is perfect for a demo or single-classroom canteen, Apache is the safer choice for real parallel load.

---

## 7. API reference

Base URL: `/api`. All responses are JSON (`Cache-Control: no-store`). Errors use `{ "error": "message" }` with `400/401/403/404/405/409/419/422/500/503`. Every response carries `X-CSRF-Token`; every non-GET request must send it back.

| Method | Endpoint | Access | Body / query | Returns |
|---|---|---|---|---|
| GET | `/auth/me.php` | public | — | `{ user: User \| null }`; bootstraps session + CSRF token |
| POST | `/auth/login.php` | public | `{ role, username, password }` (`role`: `customer` \| `employee` \| `admin`) | `{ user }` — customer usernames are picture-checked first; no picture → `401` |
| POST | `/auth/register.php` | public | `{ username, password }` (customers only, no full name) | `201 { user }` — picture-checked first, signs the customer in; no picture → `422` |
| POST | `/auth/logout.php` | session | `{}` | `{ ok: true }` |
| GET | `/avatar.php` | public | `username` query | `image/png \| jpeg \| …` cached school picture; `404` if unknown/traversal |
| GET | `/menu.php` | public | — | `{ items: CatalogItem[], addons: CatalogAddon[] }` |
| POST | `/orders/create.php` | customer | `{ items: [{ itemId, qty, addons: string[] }] }` | `201 { order }` |
| GET | `/orders/list.php` | session | `limit` 1–100 (default 50), optional `status` | `{ orders: Order[] }` — own orders for customers, all orders for staff |
| POST | `/orders/status.php` | employee, admin | `{ orderId, status }` | `{ order }` |
| GET | `/admin/overview.php` | admin | — | `{ stats, users, menu }` |
| POST | `/admin/menu.php` | admin | `{ itemId, available: boolean }` | `{ item: { id, name, available } }` |

**Objects**

```jsonc
// User (customer — only a username; avatar is the fetched school picture)
{ "id": 1, "role": "customer", "username": "sophia", "name": "sophia",
  "avatar": "/api/avatar.php?username=sophia" }

// User (staff — full name kept, no picture)
{ "id": 1, "role": "employee", "username": "ravi", "name": "Ravi Kumar", "avatar": null }

// CatalogItem                              // CatalogAddon
{ "id": "burger", "name": "Cheeseburger Wendy's Burger",   { "id": "tomato", "name": "Tomato", "price": 0.5,
  "price": 8.245, "image": "/figma/burger.png",               "kind": "topping", "available": true,
  "available": true, "sortOrder": 1 }                         "sortOrder": 1 }

// Order
{ "id": 1, "code": "SC-20261224-A98EBF", "status": "pending", "total": 16.99,
  "createdAt": "2026-12-24T08:18:02Z", "updatedAt": "2026-12-24T08:18:02Z",
  "customerName": "sophia", "customerUsername": "sophia",
  "items": [{ "itemId": "burger", "name": "Cheeseburger Wendy's Burger", "unitPrice": 8.245,
              "qty": 2, "addons": [{ "id": "tomato", "name": "Tomato", "price": 0.5 }],
              "addonsPrice": 0.5, "lineTotal": 16.99 }] }
```

**Notable status codes:** `401` not signed in / bad credentials / customer username with no school picture · `403` wrong role · `404` order/menu item/avatar picture not found · `409` sold-out item, duplicate username, illegal status transition · `419` missing/stale CSRF token (client refreshes and retries once) · `422` validation error or registration username with no school picture · `503` database unreachable.

### Pricing rule

```
lineTotal = round(item.price × qty + Σ chosen add-on prices, 3)     // each add-on is charged once per line
order.total = round(Σ lineTotal, 3)
```

The browser never supplies prices. `orders/create.php` loads prices from `menu_items` and `addons`, ignores any client-sent `price`/`total`/`lineTotal` fields, snapshots names and prices into `order_items` and `bills`, and returns the computed totals. The UI formats with `.toFixed(2)`, so `$8.245` displays as `$8.24` and `2 × 8.245` as `$16.49` like the Figma file.

### Order lifecycle

```
pending ──▶ preparing ──▶ ready ──▶ completed
   │             │           │
   └─────────────┴───────────┴────▶ cancelled
```

Only the transitions shown are allowed (`completed` and `cancelled` are terminal). Any other move returns `409`, enforced inside a `SELECT … FOR UPDATE` transaction.

---

## 8. Database (`database/schema.sql`)

| Table | Purpose | Key columns |
|---|---|---|
| `admins`, `employees` | Staff accounts (SuryaVamsi lineage) | `username` unique, `password_hash`, `full_name`, `created_at` |
| `customers` | Customer accounts (username-only) | `username` unique, `password_hash`, `picture_ext` (set from verified school picture), `created_at` |
| `menu_items` | Menu catalog + availability | `id` (`burger`, `fries`, …), `name`, `price DECIMAL(10,3)`, `image`, `is_available`, `sort_order` |
| `addons` | Toppings and side options | `id`, `name`, `price DECIMAL(10,3)`, `kind` (`topping` \| `side`), `is_available`, `sort_order` |
| `orders` | Kitchen queue | `order_code` unique, `customer_id`, `status`, `total_amount DECIMAL(10,3)`, timestamps |
| `order_items` | Immutable order lines | `order_id`, `item_id`, `item_name`, `unit_price`, `qty`, `addons_json`, `addons_price`, `line_total` |
| `bills` | SuryaVamsi billing ledger | `order_id` unique, `customer_name`, `items` JSON snapshot, `total_amount`, `created_at` |

`schema.sql` drops and recreates these tables and seeds the menu, add-ons, one employee and one admin. Customer accounts are never seeded because they require a school-picture check; `bills.customer_name` stores the customer's username. Timestamps are stored/read in UTC; the API emits ISO-8601 with `Z` and the browser renders local time.

---

## 9. Project structure

```
.
├── backend/
│   ├── config/connect.php              # mysqli connection, env overrides, UTC
│   ├── src/bootstrap.php               # JSON/errors, session, CSRF, auth guards, public_user
│   ├── src/student_picture.php         # mukschool.com picture probe + local avatar cache
│   ├── src/orders.php                  # workflow rules, hydration, select SQL
│   ├── storage/avatars/                # cached fetched student pictures (gitignored)
│   └── public/
│       ├── index.html, assets/, figma/, fonts/   # built SPA (deployed by build.ps1)
│       └── api/
│           ├── auth/{me,login,register,logout}.php
│           ├── avatar.php              # serves the cached school picture
│           ├── menu.php
│           ├── orders/{create,list,status}.php
│           └── admin/{overview,menu}.php
├── frontend/
│   ├── src/api.ts                      # typed API client, User.avatar, CSRF handling, retry
│   ├── src/App.tsx                     # customer state machine + #staff route
│   ├── src/cart.ts                     # API-price-book cart math + reconciliation
│   ├── src/screens/StaffPortal.tsx     # employee queue + admin dashboard
│   ├── src/screens/{Login,Home,Product,Payment,Popup,Profile,Search}.tsx
│   ├── src/styles.css                  # upstream Figma CSS (kept)
│   ├── src/extras.css                  # integration states, avatars + staff portal styles
│   ├── src/data.ts, fuzzy.ts, components/, helpers/
│   └── public/{figma,fonts,manifest.webmanifest}
├── database/schema.sql                 # drop + create + seed (8 items, 12 add-ons, staff accounts)
├── scripts/                            # build.ps1/.cmd, setup.ps1/.cmd, start.ps1/.cmd
├── tests/
│   ├── api_smoke.py                    # 122 HTTP integration checks (requests)
│   ├── e2e.py                          # Playwright + Chrome walkthrough of the built app
│   ├── mock_picture_server.py          # local picture host for offline verification tests
│   ├── fixtures/pictures/              # sophia.png, liam.jpg, smoke_student.png
│   └── screenshots/                    # captured by e2e.py
├── sources/                            # untouched upstream clones for reference
│   ├── backend-upstream/
│   └── frontend-upstream/
├── tools/node-v22.24.0-win-x64/        # bundled portable Node used by the scripts
└── README.md
```

---

## 10. Tests

Start the mock picture host in one terminal, then point the app at it for tests. Tests register fixture customers and place orders, so re-import `database/schema.sql` afterwards to restore pristine data.

```bat
pip install requests playwright

:: terminal 1 — keep running (serves tests/fixtures/pictures on :8090)
python tests\mock_picture_server.py --port 8090

:: terminal 2 — fresh schema + app using fixture pictures (stop an existing default server first)
"C:\xampp\mysql\bin\mysql.exe" -u root --default-character-set=utf8mb4 < database\schema.sql
powershell -ExecutionPolicy Bypass -File scripts\start.ps1 -NoBuild -NoOpen -PictureBase http://127.0.0.1:8090/
python tests\api_smoke.py

:: reset again, then drive the real browser (uses installed Chrome, no browser download)
"C:\xampp\mysql\bin\mysql.exe" -u root --default-character-set=utf8mb4 < database\schema.sql
python tests\e2e.py

:: leave the database clean (and restart the app without -PictureBase for real mukschool checks)
"C:\xampp\mysql\bin\mysql.exe" -u root --default-character-set=utf8mb4 < database\schema.sql
```

`SMOKE_BASE` and `E2E_BASE` default to `http://127.0.0.1:8080`; override them if testing another port.

- **`tests/api_smoke.py`** — **122 checks**: CSRF handshake and forged-token rejection, catalog shape, unauthenticated access, username-only registration, school-picture verification (PNG/JPG fixtures, missing-picture registration 422 + login 401, rejected username not stored), avatar bytes + path traversal 404, short-password/duplicate/invalid-username validation, server-side pricing with tampered client totals, duplicate add-on dedupe, bill creation (when the `mysql` CLI is available), 10 invalid-payload cases, customer isolation, role enforcement (customer/employee/admin), the full legal and illegal status transitions, admin statistics and menu availability, sold-out ordering, logout/re-login with fresh tokens, and role switching in one session.
- **`tests/e2e.py`** — Chrome walkthrough of the built SPA on the real API: bad login error, username-only registration for `sophia` (`sophia.png`) through the UI, fetched picture loaded in the Home name pill, product with topping + portion 2, search, cart, order submit, real order code in the popup, profile with fetched picture + order history, hold-to-logout, employee login + `pending → preparing → ready`, admin login + overview, `Complete order`, menu toggle to sold out, dark mode, 1440 px desktop and 390 px mobile layouts, username-only registration for `liam` (`liam.jpg`) seeing the sold-out tile with his picture in the name pill, and admin restoring availability. It also asserts there are no unexpected console/page errors or failed requests (only the deliberate 401 from the bad-password test is allowed), and writes every screenshot in `tests/screenshots/`.

Both suites passed against this workspace's final build (PHP 8.0.30, MySQL/MariaDB from XAMPP, Chrome, fixture picture host): **122 API checks**, and E2E with loaded 180×180 PNG/JPEG avatars.

---

## 11. Upstream gaps and honest notes

### What the upstream repos actually contained

- **SuryaVamsi backend:** the README advertises a full canteen suite, but the code is a scaffold. `admin_dashboard.php` / `employee_dashboard.php` only print "Welcome" text; `customer_login.php` and `admin_login.php` compare **plaintext** passwords; `emp_login.php` interpolates `$_POST` into a raw SQL string (SQL injection) and references an undefined `$con`; `bill_logic.php` trusts `$_POST['total_amount']` from the browser and inserts a bill without any order; there is no menu/order/cart handling and no CSRF protection. In this project those flows are rebuilt rather than reused verbatim.
- **szndxyz frontend:** visually complete for the seven Figma screens, but with no backend — login accepted any input (or was cosmetic), nothing was saved, "Submit Order" only cleared the cart, and the menu was static in `data.ts`. The profile sheet had no order history. The Home tile CSS clipped two-line item names under the price; that specific upstream bug was fixed in `extras.css`.

### Deliberate limitations of this build

- **No online payment** — orders are pay-at-the-counter, matching both upstreams. The "Payment" screen builds the order, not a transaction.
- **Demo-grade operations** — no rate limiting or account lockout on login, no password reset/email verification, no audit log. `secure` cookie flag turns on automatically only when HTTPS is detected, so use a TLS-terminating proxy for production.
- **Single-canteen, single-currency** — no multi-tenant canteens, taxes, discounts, or configurable currency (USD is hard-coded in the UI copy and `$` formatting).
- **Admin scope** — admins can toggle availability and view stats/accounts; they cannot yet edit prices, add/remove dishes, upload photos, or create/edit staff accounts from the UI (seeded via SQL). Accounts page is read-only.
- **Order model** — no per-line special instructions, stock counts beyond "available / sold out", pickup time slots, or refunds. Because prices/names are snapshotted into `order_items` and `bills`, changing a menu price later does not rewrite history (intentional).
- **Refresh model** — the staff queue polls every 8 s while visible; there are no WebSockets/SSE, so two staff members could race on the same order (the server rejects an illegal transition with `409` and the queue refreshes).
- **"Today" statistics** use the UTC calendar date (`UTC_DATE()`), while timestamps display in the browser's local timezone. Near local midnight the "today" numbers can roll over at UTC midnight rather than local midnight.
- **PHP built-in server** is single-threaded and suited to demos/classroom use; use Apache/Nginx + PHP-FPM for production. The built SPA expects to be served from the origin root (absolute `/figma`, `/fonts`, `/api` paths).
- **Money display quirk** — prices carry 3 decimals (`8.245`); the UI rounds with `Number.toFixed(2)` for display, which is why `8.245 × 2` shows `$16.49` while the stored total of a 2-burger line is `16.99` with add-ons. This matches the Figma design; a real till would use integer cents and explicit tax/rounding rules.
- **Customer verification is external and fail-closed** — customer login and registration make live HTTPS requests to `https://mukschool.com/ckstudent/fileupload/<username>.<ext>` (jpg/jpeg/png/gif/webp/bmp). If that host is down, slow, blocks this machine, or changes its naming scheme, customers cannot sign in or register (staff login, menu and orders already in the database are unaffected). The check proves only that a matching image file exists and is a valid image; it is not proof that the person registering owns that school identity. Anyone who knows an unregistered student's username could claim it with their own password — there is no email/ID ownership step or admin claim-reset workflow.
- **Customers are username-only** — by design there is no `full_name` or `student_id` for normal customers, so bills, order history, staff queue and admin accounts display the username (no real-name search). Staff roles keep their full names.
- **Picture cache behaviour** — fetched pictures are stored under `backend/storage/avatars/` (sha256 of lowercase username, extension from the remote file) and served by `/api/avatar.php`; each customer login/register re-fetches from the remote host and refreshes the cached extension. A picture that disappears from the school host later remains in the local cache and is still shown to already-authenticated sessions until cache cleanup; `avatar.php` returns 404 once both the cache and remote copy are missing. Remote picture changes take effect on the next customer login.
- **Test/demo pictures are fixtures** — `sophia`, `liam` and `smoke_student` exist only when the mock picture host (`tests/fixtures/pictures/`, `-PictureBase http://127.0.0.1:8090/`) is used. They are not real mukschool.com records.
- **Staff dev credentials** are intentionally simple and public (`ravi / employee123`, `admin / admin123`); customer passwords are chosen at registration. Replace staff credentials before any real deployment.

### Good next steps

1. Staff/admin account management and menu CRUD with image uploads.
2. Real-time queue (SSE or WebSocket) and an order-ready notification for customers.
3. Stock counts per item, pickup slots, and cancellation policies.
4. Integer-cent money handling with configurable locale/currency.
5. Rate limiting, lockout, password reset, HTTPS-only cookies, audit trail.
6. Configurable "today" timezone per canteen and CSV sales export.
7. Customer identity ownership proof (school email/OTP or admin claim queue) and remote-picture cache refresh/cleanup policy.

---

## 12. Credits

- Customer UI, design tokens, Figma assets: **[szndxyz/smart-canteen](https://github.com/szndxyz/smart-canteen)**
- Role model, billing ledger concept, original PHP scaffold: **[SuryaVamsi-P/Smart-Canteen-Management-Platform](https://github.com/SuryaVamsi-P/Smart-Canteen-Management-Platform)**
- Both upstream copies are kept unmodified in `sources/` for reference and comparison.
