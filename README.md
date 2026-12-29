# Smart Canteen

**An EMI Open House Project Competition entry.**

Smart Canteen is a complete school canteen ordering platform. Students order food from their phone, and canteen staff run the kitchen and manage shops from one staff portal. Everything is built for this project: the design, the customer app, the staff portal, the server and the database.

---

## What it is

A school canteen is busy at break time. Smart Canteen makes ordering fast and simple:

- **Students** sign in with their school student number, browse shops, pick food with extras and sides, place an order, and track it from their profile.
- **Employees** sign up for an account, wait for admin approval, then request a shop, add food to it, and work the live order queue.
- **Admins** approve employee and shop requests, watch sales, control shop availability, and keep the queue moving.

The customer app is made for phones. It uses a fixed 430 × 932 design frame that always stays upright and scales to fit any screen. The staff portal works on both phone and computer.

---

## What it uses

| Part | Built with |
|---|---|
| Customer app and staff portal | React 18, TypeScript, Vite, HTML and CSS |
| Icons and motion | Hugeicons, Motion |
| Server | Cloudflare Workers with TypeScript |
| Database | Cloudflare D1 (SQLite) |
| Security | Web Crypto password hashing, signed session cookies, CSRF tokens |
| Storage on the device | `localStorage` for theme and cart |
| Phone polish | iOS 26 Safari viewport and safe-area support, light and dark themes, images compressed on the device before upload |

---

## How it works

### One app, one server

The browser loads one web app. The same server serves the pages and the data. The customer app and the staff portal share one account system and one database.

### Customer app

1. **Sign in** with a school student number. The student number is checked against the school student records. A valid number gets a canteen account on first sign-in. Students do not need a password.
2. **Home** shows every available shop as a card, with a search bar and a name pill that shows the student's picture.
3. **Shop** opens a shop and shows its food in a card grid.
4. **Product** shows the photo, price, portion steps, sides and extras for one item. Extras and sides belong to the shop that made the food.
5. **Cart and Payment** keep the order on the device while the student shops. The server sets every price, so the browser cannot change a total.
6. **Order placed** shows a real order code and total. The order goes straight to the staff queue.
7. **Profile** shows the student's picture and recent orders with live status badges.

### Staff portal

Staff open the portal on the staff page of the same site.

**Employees**

- Sign up for an employee account. The account works after an admin approves it.
- Request a new shop with a name, category and logo.
- Once a shop is approved, add food to it: name, price, photo, category, sides and extras.
- See their shops and their food in one workspace.
- Work the **order queue**: move orders from pending to preparing, ready and completed, or cancel an order with a confirm popup.

**Admins**

- **Overview**: today's order value, live queue size, pending approvals and customer count.
- **Sales graph**: switch between Day, Week, Month, Year and Total to see orders and value over time.
- **Pending requests**: approve or reject employee accounts and new shops.
- **Shop availability**: switch a shop between available and sold out, or delete it. A sold-out shop cannot be ordered from.

### Order lifecycle

```
Pending  ->  Preparing  ->  Ready  ->  Completed
   |             |            |
   +-------------+------------+------>  Cancelled
```

Only these moves are allowed. The server checks every change and rejects an illegal move, so two staff members cannot put an order into the wrong state. Prices and names are saved with each order line, so later menu edits do not change old orders.

### Accounts and safety

- Student accounts use only a student number. Staff accounts use a username and password.
- Passwords are stored only as secure hashes, never as plain text.
- Every session gets a security token. Each change request must send that token back.
- The server checks the role for every action. A customer cannot use staff actions, and an employee cannot use admin actions.
- Staff access opens from its own staff page. The student login page has no staff button.

### Phone experience

- The app fits every screen with safe-area spacing, so nothing sits under the notch or the home bar.
- On iOS 26 Safari, the phone status bar and Safari's bottom search bar show the page behind them like clear glass.
- The light and dark themes save on the device and apply before the page first paints, so there is no flash.
- On a computer or tablet, a window that is taller than it is wide shows a rotate notice, so the frame always stays upright.

---

## Main features

- Student sign-in with student number and school picture
- Shop cards, food card grid, search and product pages
- Sides, extras and portion steps for each food item
- Cart with order summary and real order codes
- Order history with live status badges
- Employee sign-up with admin approval
- Shop requests with admin approval
- Food uploads with photos, sides and extras
- Live order queue with status filters and cancel confirm
- Sales graph by day, week, month, year and total
- Shop availability switch and delete
- Light and dark themes
- Responsive staff portal for phone and computer
- Clear glass phone bars on iOS 26 Safari

---

## Credits

**Smart Canteen** — project idea, design, customer app, staff portal, server, database, testing and documentation — made for the **EMI Open House Project Competition**.

All features, designs and code in this project are credited to the Smart Canteen project team and the EMI Open House Project Competition. Built with the open tools listed under "What it uses".
