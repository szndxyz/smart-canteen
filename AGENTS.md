# AGENTS.md — Smart Canteen

## Project overview

Smart Canteen is a canteen ordering app with two parts:

- `frontend/` — React 18 + TypeScript + Vite SPA. Mobile-first 430×932 Figma frame, light/dark theme, customer flow and staff portal (`#staff`).
- `backend/` — PHP 8 JSON API + serves the built SPA from `backend/public`.
- `database/schema.sql` — MySQL schema + seed data.
- One origin serves both UI and `/api`; cookie sessions, CSRF token in `X-CSRF-Token`.

## Run and build

- Start everything: `scripts/start.cmd` (builds frontend, imports schema, starts PHP on :8080).
- Build frontend only: `cd frontend && npm run build` (output copied to `backend/public` by `scripts/build.ps1`).
- Dev mode: PHP on :8000 + Vite on :5173 (Vite proxies `/api`).
- Tests: see README section 10. API smoke (`tests/api_smoke.py`), browser E2E (`tests/e2e.py`), mock picture host (`tests/mock_picture_server.py`).

## Key files

- `frontend/src/App.tsx` — routing, auth state, theme, stage fit.
- `frontend/src/screens/Login.tsx` — customer login/register (no staff portal button).
- `frontend/src/screens/StaffPortal.tsx` — employee queue + admin dashboard.
- `frontend/src/components/glass/*` — Liquid Glass components from freedesignmd.
- `frontend/src/styles.css`, `extras.css` — styling.
- `frontend/index.html` — viewport, theme-color, initial theme script.

## Conventions

- TypeScript strict, no unused locals/params.
- Use relative imports within `frontend/src`.
- Dev servers bind to 127.0.0.1, never 0.0.0.0.
- Keep the 430×932 frame and contain-fit scaling; landscape viewports (phones, tablets, PCs) rotate the frame.
- Theme changes must update `meta[name="theme-color"]`, `color-scheme`, and root background (Safari fix).
- Do not reintroduce the staff/admin portal button on the login page; staff access is via `#staff`.

## Notes for AI agents

- Staff portal is reachable by hash `#staff`, not by a login-page button.
- Customer usernames are verified against the school picture host before account access.
- Money uses 3 decimals in DB, displayed with 2 decimals.
- Run `npm run build` (tsc + vite) after frontend changes.
