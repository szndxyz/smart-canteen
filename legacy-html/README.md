# Smart Canteen

Standalone HTML/CSS/JS canteen ordering app. No build step, no backend — everything runs in the browser and persists in `localStorage`.

## Run it

Double-click **`Start Smart Canteen.bat`** (or run `python serve.py` in this folder).

| Where | URL |
|---|---|
| This PC | http://localhost:8080 |
| Phone (same Wi-Fi) | http://192.168.150.88:8080 |

The server listens on `0.0.0.0:8080`, so any device on the same network can open it. Custom port: `python serve.py 9000`.

If the phone still can't connect, open an Administrator PowerShell once and run:

```powershell
New-NetFirewallRule -DisplayName "Smart Canteen (TCP 8080)" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 8080 -Profile Private,Domain
```

## Files

| File | What it is |
|---|---|
| `index.html` | All views: menu, orders, staff, cart drawer, checkout + success modals |
| `styles.css` | Warm responsive theme, mobile-first |
| `data.js` | Menu catalogue — add/edit items, prices, categories here |
| `app.js` | Cart, checkout, order lifecycle, staff dashboard, localStorage sync |
| `serve.py` | Static server bound to all interfaces, no-cache headers |
| `Start Smart Canteen.bat` | One-click launcher |
| `start-firewall.ps1` | Adds the inbound firewall rule when run as admin |

## How it works

- **Menu** — search, category tabs, 23 items with veg/non-veg, calories, prep time, qty steppers.
- **Cart → Checkout** — name, 10-digit phone, dine-in table or pickup, pickup slot, cash/UPI, kitchen notes. 5% GST added. Token numbers start at `#101` and increment.
- **Orders** — live status progress bar: Received → Preparing → Ready for pickup → Collected.
- **Staff** (`http://localhost:8080/#staff`) — live order queue, stats for the day, advance status or cancel. Open the customer page in one tab and Staff in another to see orders sync in real time (same browser/origin, via `storage` events).
- **Phone access** — orders placed on the phone are saved on the phone's own browser storage. The Staff dashboard only sees orders placed from the same browser (tabs on one device); there is no shared server database.
