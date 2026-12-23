# Smart Canteen — React build of the Figma file

React + Vite port of Figma file `JslXfTGnJvEZpNFi3rh6oR` ("Smart canteen"), rendered at the
exact 430×932 frame geometry (iPhone 16 Pro Max) from the exported design contexts.

## Run

```
npm install
npm run build          # -> dist/
python serve.py        # serves dist/ on 0.0.0.0:8080
```

- This PC : http://localhost:8080
- Phone   : http://192.168.150.88:8080 (same Wi-Fi; firewall rule from start-firewall.ps1)

`Start Smart Canteen.bat` does the firewall rule + `serve.py` in one double-click.
`npm run dev` runs Vite on :5173 for live editing.

## Screens (frames in the Figma file)

| Screen | Figma frame | Source |
|---|---|---|
| Login | 2114:64 | `src/screens/Login.tsx` |
| Start page | 2105:102 | `src/screens/Home.tsx` (8 tiles filled with the menu items) |
| Searching | 2110:28 | `src/screens/Search.tsx` |
| product 1 | 1:132 | `src/screens/Product.tsx` (toppings 7, side options 5, portion stepper) |
| Payment | 1:499 | `src/screens/Payment.tsx` |
| Pop up message | 1:547 | `src/screens/Popup.tsx` (overlay on Payment) |
| User profile | 1:558 | `src/screens/Profile.tsx` |

Flow: Login → Start page → tile/Search → Product → Add to cart (stays on the
product; the cart updates silently) → Back to Home → cart FAB → Payment (itemized cart
list) → Submit Order → Popup → Go Back (cart cleared). Profile pill → profile →
hold "Log out" 1.6 s (`HoldToConfirmButton`) → Login.

Layout: `App.tsx` measures the viewport and scales the 430px design column so it fills
the whole page (`--u`); the column height never drops below the 932px frame, top
elements keep their Figma offsets and bottom elements (CTAs, totals, cart FAB) are
`bottom`-anchored, so nothing clips at any phone size. Backgrounds are full-bleed.

## Files

- `src/data.ts` — menu + add-on geometry (shadow/image offsets folded from the Figma CSS insets)
- `src/cart.ts` — line/total math (`$8.245` item prints `$8.24`, portion 2 prints `$16.49` like the file)
- `src/styles.css` — every frame coordinate, fonts (Roboto / Inter / Poppins / Noto Sans Thai local in `public/fonts`)
- `public/figma/` — the 45 assets downloaded from the Figma file
- `figma-context/` — raw MCP design contexts + page metadata the build was derived from
- `figma-assets/` — pristine copies of the downloaded assets
- `legacy-html/` — the earlier hand-written HTML version
