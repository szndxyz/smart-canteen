"""API smoke / integration tests for the Smart Canteen PHP backend.

Run against a server whose STUDENT_PICTURE_BASE points to the local fixture
picture server (tests/mock_picture_server.py):

    python tests/mock_picture_server.py --port 8090
    powershell -ExecutionPolicy Bypass -File scripts\\start.ps1 -NoOpen -PictureBase http://127.0.0.1:8090/
    python tests/api_smoke.py

The script registers throw-away fixture customers (smoke_student, sophia, liam),
places a few orders, toggles one menu item off and back on, and walks an order
through the whole kitchen workflow. Re-import database/schema.sql afterwards
to leave the demo data pristine.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

import requests

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE = os.environ.get("SMOKE_BASE", "http://127.0.0.1:8080").rstrip("/")
MYSQL = os.environ.get("MYSQL_BIN", r"C:\xampp\mysql\bin\mysql.exe")
FIXTURES = Path(__file__).resolve().parent / "fixtures" / "pictures"

passed = 0


def check(condition: bool, label: str, detail: Any = "") -> None:
    global passed
    if not condition:
        raise AssertionError(f"{label} {detail}")
    passed += 1
    print(f"  ok  {label}")


class Api:
    """Mimics the SPA client: keeps the X-CSRF-Token header in sync and retries once on 419."""

    def __init__(self) -> None:
        self.http = requests.Session()
        self.token = ""

    def _capture(self, res: requests.Response) -> None:
        token = res.headers.get("X-CSRF-Token")
        if token:
            self.token = token

    def _raw(self, method: str, path: str, body: dict | None = None, send_token: bool = True):
        headers = {}
        if body is not None:
            headers["Content-Type"] = "application/json"
        if method != "GET" and send_token and self.token:
            headers["X-CSRF-Token"] = self.token
        res = self.http.request(method, BASE + path, json=body, headers=headers, timeout=15)
        self._capture(res)
        return res

    def get(self, path: str):
        return self._raw("GET", path)

    def post(self, path: str, body: dict | None = None, send_token: bool = True):
        if send_token and not self.token:
            self._raw("GET", "/api/auth/me.php")
        res = self._raw("POST", path, body if body is not None else {}, send_token=send_token)
        if res.status_code == 419 and send_token:
            self.token = ""
            self._raw("GET", "/api/auth/me.php")
            res = self._raw("POST", path, body if body is not None else {})
        return res

    def me(self):
        return self._raw("GET", "/api/auth/me.php")

    def login(self, role: str, username: str, password: str | None = None):
        # Students send only their student number; staff also send a password.
        body: dict[str, Any] = {"role": role, "username": username}
        if password is not None:
            body["password"] = password
        return self.post("/api/auth/login.php", body)


def mysql_scalar(sql: str) -> str | None:
    if not Path(MYSQL).exists():
        return None
    try:
        out = subprocess.run(
            [MYSQL, "-u", "root", "--default-character-set=utf8mb4", "-N", "-B", "canteen_db", "-e", sql],
            capture_output=True,
            text=True,
            timeout=15,
            encoding="utf-8",
            errors="replace",
        )
    except OSError:
        return None
    if out.returncode != 0:
        return None
    return out.stdout.strip()


def main() -> int:
    print("0. Clean session + CSRF handshake")
    anon = Api()
    res = anon.me()
    check(res.status_code == 200 and res.json() == {"user": None}, "GET /auth/me.php -> anonymous user + token")
    check(bool(res.headers.get("X-CSRF-Token")), "X-CSRF-Token header exposed")
    check(anon.http.cookies.get("CANTEEN_SESSID") is not None, "session cookie set")

    res = requests.post(BASE + "/api/auth/login.php", json={"role": "customer", "username": "sophia", "password": "canteen123"}, timeout=15)
    check(res.status_code == 419, "POST without CSRF token -> 419", res.status_code)
    res = requests.post(
        BASE + "/api/auth/login.php",
        json={"role": "customer", "username": "sophia", "password": "canteen123"},
        headers={"X-CSRF-Token": "not-a-real-token"},
        timeout=15,
    )
    check(res.status_code == 419, "POST with forged CSRF token -> 419", res.status_code)

    print("1. Public catalog")
    res = anon.get("/api/menu.php")
    catalog = res.json()
    check(res.status_code == 200, "GET /menu.php -> 200")
    check(len(catalog["items"]) == 8 and len(catalog["addons"]) == 12, "8 menu items + 12 add-ons", {k: len(v) for k, v in catalog.items()})
    check(catalog["items"][0]["id"] == "burger" and catalog["items"][0]["price"] == 8.245, "burger price 8.245")
    check(all("available" in a and a["kind"] in ("topping", "side") for a in catalog["addons"]), "add-ons carry kind + availability")
    items = {item["id"]: item for item in catalog["items"]}
    addons = {a["id"]: a for a in catalog["addons"]}

    print("2. Unauthenticated access is rejected")
    check(anon.get("/api/orders/list.php").status_code == 401, "orders list without session -> 401")
    check(anon.post("/api/orders/create.php", {"items": []}).status_code == 401, "order create without session -> 401")
    check(anon.get("/api/orders/list.php?limit=0").status_code == 401, "list validates auth before query params")
    check(anon.get("/api/admin/overview.php").status_code == 401, "admin overview without session -> 401")
    check(anon.post("/api/orders/status.php", {"orderId": 1, "status": "ready"}).status_code == 401, "status update without session -> 401")

    print("3. Customer registration + school-picture verification")
    cust = Api()
    cust.me()
    stamp = str(int(time.time()))[-7:]
    username = "smoke_student"
    # Students have only a student number (username) — no password is sent or stored.
    res = cust.post("/api/auth/register.php", {"username": username})
    check(res.status_code == 201, "register with a real student number -> 201", res.text[:160])
    user = res.json()["user"]
    check(user["username"] == username and user["name"] == username and user["role"] == "customer", "customer has username only (name = username)")
    check(set(user) == {"id", "role", "username", "name", "avatar"}, "user exposes only id/role/username/name/avatar", sorted(user))
    check(user["avatar"] == f"/api/avatar.php?username={username}", "user carries the fetched-picture avatar URL", user["avatar"])
    res = requests.get(BASE + user["avatar"], allow_redirects=False, timeout=15)
    picture_base = os.environ.get("STUDENT_PICTURE_BASE", "http://127.0.0.1:8090/").rstrip("/") + "/"
    check(
        res.status_code == 302
        and res.headers.get("Location") == f"{picture_base}{username}.png"
        and "public" in res.headers.get("Cache-Control", ""),
        "avatar endpoint redirects to the school picture URL (cacheable)",
        f"{res.status_code} {res.headers.get('Location')} {res.headers.get('Cache-Control')}",
    )
    res = cust.get(user["avatar"])
    fixture = (FIXTURES / f"{username}.png").read_bytes()
    check(res.status_code == 200 and res.headers.get("Content-Type") == "image/png" and res.content == fixture, "followed avatar URL serves the school PNG picture")
    check(anon.get("/api/avatar.php?username=ghost_student").status_code == 404, "avatar for a non-real username -> 404")
    check(anon.get("/api/avatar.php?username=../ravi").status_code == 404, "avatar path-traversal username -> 404")

    other = Api()
    other.me()
    res = other.post("/api/auth/register.php", {"username": username})
    check(res.status_code == 409, "duplicate username -> 409", res.status_code)
    res = other.post("/api/auth/register.php", {"username": "bad name!"})
    check(res.status_code == 422, "invalid username -> 422", res.status_code)
    res = other.post("/api/auth/register.php", {"username": "ab"})
    check(res.status_code == 422, "too-short student number -> 422", res.status_code)
    ghost = "ghost_" + stamp
    res = other.post("/api/auth/register.php", {"username": ghost})
    check(res.status_code == 422 and "school student records" in res.json()["error"], "register student number with no school picture -> 422", res.text[:140])
    res = other.login("customer", ghost)
    check(res.status_code == 401 and "school student records" in res.json()["error"], "login student number with no school picture -> 401", res.text[:140])
    ghost_count = mysql_scalar(f"SELECT COUNT(*) FROM customers WHERE username = '{ghost}'")
    check(ghost_count in (None, "0"), "rejected student number is not stored", ghost_count)
    res = other.login("customer", username)
    check(res.status_code == 200 and res.json()["user"]["name"] == username, "login with only the student number -> 200")
    check("password" not in res.text.lower() and "hash" not in res.text.lower(), "login response never contains a password/hash")

    # Register the two fixture students (PNG + JPG) used by the remaining checks and E2E.
    for demo_user in ["sophia", "liam"]:
        demo = Api()
        demo.me()
        res = demo.post("/api/auth/register.php", {"username": demo_user})
        check(res.status_code == 201 and res.json()["user"]["name"] == demo_user, f"register fixture customer {demo_user} -> 201", res.text[:140])

    print("4. Server-side pricing + order creation")
    tomato, cheese, bacon = addons["tomato"]["price"], addons["cheese"]["price"], addons["bacons"]["price"]
    # The browser also sends bogus price/total fields; the API must ignore them.
    draft = {
        "items": [
            {"itemId": "burger", "qty": 2, "addons": ["tomato", "cheese"], "unitPrice": 0.01, "lineTotal": 0.02},
            {"itemId": "fries", "qty": 1, "addons": ["bacons"], "price": 0.0},
        ],
        "total": 0.01,
    }
    res = cust.post("/api/orders/create.php", draft)
    check(res.status_code == 201, "create order -> 201", res.text[:200])
    order = res.json()["order"]
    order_id = order["id"]
    expected_first = round(items["burger"]["price"] * 2 + tomato + cheese, 3)
    expected_second = round(items["fries"]["price"] + bacon, 3)
    expected_total = round(expected_first + expected_second, 3)
    check(order["status"] == "pending" and order["customerName"] == username and order["customerUsername"] == username, "new order is pending and belongs to the caller (name = username)")
    check(re.fullmatch(r"SC-\d{8}-[A-F0-9]{6}", order["code"]) is not None, "order code format SC-YYYYMMDD-XXXXXX", order["code"])
    check(len(order["items"]) == 2, "two order lines persisted")
    first, second = order["items"]
    check(first["unitPrice"] == 8.245 and first["qty"] == 2, "line stores server-side unit price and qty")
    check([a["id"] for a in first["addons"]] == ["tomato", "cheese"], "add-ons snapshotted with names/prices", first["addons"])
    check(first["addonsPrice"] == round(tomato + cheese, 2), "add-ons price summed per line", first["addonsPrice"])
    check(first["lineTotal"] == expected_first, f"burger line total = {expected_first}", first["lineTotal"])
    check(second["lineTotal"] == expected_second, f"fries line total = {expected_second}", second["lineTotal"])
    check(order["total"] == expected_total, f"order total = {expected_total} (client's 0.01 ignored)", order["total"])
    print(f"      order {order['code']} total ${expected_total:.2f}")
    bill_count = mysql_scalar(f"SELECT COUNT(*) FROM bills WHERE order_id = {order_id}")
    if bill_count is None:
        print("  --  bills ledger check skipped (mysql CLI not available)")
    else:
        check(bill_count == "1", "bills ledger has exactly one bill for the order", bill_count)

    # Duplicate add-ons are charged once; integer/float tricks are rejected.
    res = cust.post("/api/orders/create.php", {"items": [{"itemId": "coleslaw", "qty": 1, "addons": ["cheese", "cheese"]}]})
    dup = res.json()["order"]
    check(res.status_code == 201 and dup["total"] == round(items["coleslaw"]["price"] + cheese, 3), "duplicate add-on ids charged once", dup["total"])
    check(len(dup["items"][0]["addons"]) == 1, "duplicate add-on stored once")
    dup_id = dup["id"]

    print("5. Order validation")
    bad_payloads = [
        ({"items": []}, 422, "empty cart"),
        ({"items": "burger"}, 422, "items not a list"),
        ({"items": [{"itemId": "unicorn", "qty": 1}]}, 422, "unknown menu item"),
        ({"items": [{"itemId": "burger", "qty": 0}]}, 422, "quantity 0"),
        ({"items": [{"itemId": "burger", "qty": 100}]}, 422, "quantity 100"),
        ({"items": [{"itemId": "burger", "qty": 1.5}]}, 422, "fractional quantity"),
        ({"items": [{"itemId": "burger", "qty": "2"}]}, 422, "string quantity"),
        ({"items": [{"itemId": "burger", "qty": 1, "addons": ["gold-leaf"]}]}, 422, "unknown add-on"),
        ({"items": [{"itemId": "burger", "qty": 1, "addons": "cheese"}]}, 422, "add-ons not a list"),
        ({"items": [{"itemId": "burger", "qty": 1}] * 41}, 422, "more than 40 lines"),
    ]
    for payload, status, label in bad_payloads:
        res = cust.post("/api/orders/create.php", payload)
        check(res.status_code == status and "error" in res.json(), f"{label} -> {status}", res.status_code)

    res = cust.post("/api/orders/create.php", {"items": [{"itemId": "burger", "qty": 2, "addons": []}]})
    plain_burger = res.json()["order"]
    check(plain_burger["total"] == round(items["burger"]["price"] * 2, 3), "no add-ons: 2 x 8.245 = 16.49", plain_burger["total"])
    plain_id = plain_burger["id"]

    print("6. Order history + customer isolation")
    res = cust.get("/api/orders/list.php?limit=10")
    own = res.json()["orders"]
    check(res.status_code == 200 and [o["id"] for o in own][:2] == [plain_id, dup_id], "own orders newest first; includes the new orders")
    check(all(o["customerUsername"] == username for o in own), "customer only sees their own orders")
    bystander = Api()
    bystander.me()
    check(bystander.login("customer", "sophia").status_code == 200, "fixture customer sophia logs in with her student number")
    res = bystander.get("/api/orders/list.php?limit=10")
    check(res.status_code == 200 and all(o["customerUsername"] != username for o in res.json()["orders"]), "another customer cannot see them")
    check(res.json()["orders"] == [], "sophia starts with an empty order history")
    check(len({o["code"] for o in own}) == len(own), "order codes are distinct")
    check(cust.get("/api/orders/list.php?limit=0").status_code == 422, "limit 0 -> 422")
    check(cust.get("/api/orders/list.php?limit=101").status_code == 422, "limit 101 -> 422")
    check(cust.get("/api/orders/list.php?status=delivered").status_code == 422, "unknown status filter -> 422")
    res = cust.get("/api/orders/list.php?limit=10&status=pending")
    check(res.status_code == 200 and all(o["status"] == "pending" for o in res.json()["orders"]), "status filter works")

    print("7. Role enforcement (customer)")
    check(cust.post("/api/orders/status.php", {"orderId": order_id, "status": "preparing"}).status_code == 403, "customer cannot change status -> 403")
    check(cust.get("/api/admin/overview.php").status_code == 403, "customer cannot read admin overview -> 403")
    check(cust.post("/api/admin/menu.php", {"itemId": "bacons", "available": False}).status_code == 403, "customer cannot toggle menu -> 403")

    print("8. Employee workflow")
    emp = Api()
    emp.me()
    check(emp.login("employee", "ravi", "employee123").status_code == 200, "employee ravi logs in")
    check(emp.get("/api/admin/overview.php").status_code == 403, "employee cannot read admin overview -> 403")
    check(emp.post("/api/admin/menu.php", {"itemId": "bacons", "available": False}).status_code == 403, "employee cannot toggle menu -> 403")
    res = emp.get("/api/orders/list.php?limit=100")
    queue = res.json()["orders"]
    check(res.status_code == 200 and {order_id, dup_id, plain_id} <= {o["id"] for o in queue}, "employee sees the whole queue")
    check(all(o["customerName"] == username and o["customerUsername"] == username for o in queue if o["id"] in (order_id, plain_id)), "queue rows carry matching customer name + username for staff")
    res = emp.get("/api/orders/list.php?limit=100&status=pending")
    pending_ids = {o["id"] for o in res.json()["orders"]}
    check({order_id, dup_id, plain_id} <= pending_ids, "employee pending filter returns the new pending orders")

    def set_status(api: Api, oid: int, status: str):
        return api.post("/api/orders/status.php", {"orderId": oid, "status": status})

    check(set_status(cust, order_id, "preparing").status_code == 403, "customer still cannot move an order")
    res = set_status(emp, order_id, "completed")
    check(res.status_code == 409, "pending -> completed is rejected (409)", res.status_code)
    res = set_status(emp, order_id, "preparing")
    check(res.status_code == 200 and res.json()["order"]["status"] == "preparing", "pending -> preparing")
    res = set_status(emp, order_id, "pending")
    check(res.status_code == 409, "preparing -> pending is rejected (409)", res.status_code)
    res = set_status(emp, order_id, "ready")
    check(res.status_code == 200 and res.json()["order"]["status"] == "ready", "preparing -> ready")
    res = set_status(emp, order_id, "completed")
    check(res.status_code == 200 and res.json()["order"]["status"] == "completed", "ready -> completed")
    check(res.json()["order"]["updatedAt"] >= res.json()["order"]["createdAt"], "updatedAt moves with the status")
    res = set_status(emp, order_id, "cancelled")
    check(res.status_code == 409, "completed -> cancelled is rejected (409)", res.status_code)
    check(set_status(emp, dup_id, "cancelled").status_code == 200, "pending -> cancelled allowed")
    check(set_status(emp, dup_id, "preparing").status_code == 409, "cancelled is terminal")
    check(set_status(emp, 999999, "preparing").status_code == 404, "unknown order -> 404")
    check(set_status(emp, order_id, "delivered").status_code == 422, "unknown status -> 422")
    check(emp.post("/api/orders/status.php", {"orderId": "abc", "status": "ready"}).status_code == 422, "non-numeric order id -> 422")

    print("9. Admin overview + menu availability")
    admin = Api()
    admin.me()
    check(admin.login("admin", "sumintra", "sumintrakraisin").status_code == 200, "admin logs in")
    res = admin.get("/api/admin/overview.php")
    overview = res.json()
    check(res.status_code == 200 and set(overview) == {"stats", "users", "menu"}, "overview has stats, users, menu")
    stats = overview["stats"]
    check(stats["totalOrders"] == 3, "totalOrders counts the 3 smoke orders placed so far", stats["totalOrders"])
    check(stats["completedOrders"] == 1, "one completed order", stats["completedOrders"])
    check(stats["cancelledOrders"] == 1, "one cancelled order", stats["cancelledOrders"])
    check(stats["activeOrders"] == 1, "one active order left in the queue", stats["activeOrders"])
    check(stats["pendingOrders"] == 1 and stats["ordersToday"] == 2, "pending = 1; today's orders excludes the cancelled one (2)")
    check(stats["revenueTotal"] == round(expected_total + plain_burger["total"], 2), "revenue excludes cancelled order", stats["revenueTotal"])
    customers = {c["username"]: c for c in overview["users"]["customers"]}
    check(set(customers) == {username, "sophia", "liam"}, "all registered fixture customers listed", sorted(customers))
    check(username in customers and customers[username]["orderCount"] == 3, "new customer listed with 3 orders")
    check(customers["sophia"]["orderCount"] == 0, "second customer starts with 0 orders in a fresh schema")
    check(set(customers[username]) == {"id", "username", "orderCount", "createdAt"}, "customer account rows expose username only", sorted(customers[username]))
    check(len(overview["users"]["employees"]) == 1 and len(overview["users"]["admins"]) == 1, "1 employee + 1 admin account")
    check(overview["users"]["counts"] == {"customers": 3, "employees": 1, "admins": 1}, "account counts")
    check(len(overview["menu"]) == 8 and all("available" in m for m in overview["menu"]), "menu availability list")

    check(admin.post("/api/admin/menu.php", {"itemId": "bacons", "available": "no"}).status_code == 422, "availability must be boolean -> 422")
    check(admin.post("/api/admin/menu.php", {"itemId": "unicorn", "available": False}).status_code == 404, "unknown menu item -> 404")
    res = admin.post("/api/admin/menu.php", {"itemId": "bacons", "available": False})
    check(res.status_code == 200 and res.json()["item"] == {"id": "bacons", "name": "Bacon Bites", "available": False}, "admin marks Bacon Bites sold out")
    check({i["id"]: i for i in anon.get("/api/menu.php").json()["items"]}["bacons"]["available"] is False, "public catalog reflects sold-out item")
    res = cust.post("/api/orders/create.php", {"items": [{"itemId": "bacons", "qty": 1}]})
    check(res.status_code == 409 and "sold out" in res.json()["error"].lower(), "ordering a sold-out item -> 409", res.text[:100])
    res = cust.post("/api/orders/create.php", {"items": [{"itemId": "fries", "qty": 1, "addons": []}]})
    check(res.status_code == 201, "other items can still be ordered")
    stats_later = admin.get("/api/admin/overview.php").json()["stats"]
    check(
        stats_later["totalOrders"] == 4
        and stats_later["activeOrders"] == 2
        and stats_later["pendingOrders"] == 2
        and stats_later["ordersToday"] == 3
        and stats_later["revenueTotal"] == round(expected_total + plain_burger["total"] + items["fries"]["price"], 2),
        "overview reflects the new fries order (+1 order, +$3.50 revenue)",
        stats_later,
    )
    check(admin.post("/api/admin/menu.php", {"itemId": "bacons", "available": True}).status_code == 200, "admin restores Bacon Bites")
    check({i["id"]: i for i in anon.get("/api/menu.php").json()["items"]}["bacons"]["available"] is True, "public catalog reflects availability again")

    print("10. Logout + re-login (fresh CSRF token)")
    res = cust.post("/api/auth/logout.php", {})
    check(res.status_code == 200 and res.json() == {"ok": True}, "logout -> 200")
    check(cust.get("/api/orders/list.php").status_code == 401, "session is dead after logout")
    check(cust.me().json() == {"user": None}, "me returns null after logout")
    check(cust.token != "", "anonymous session/token re-established by me")
    res = cust.login("customer", username)
    check(res.status_code == 200, "login again right after logout succeeds with the new token", res.status_code)
    check(cust.post("/api/auth/logout.php", {}).status_code == 200, "second logout -> 200")

    print(f"11. Session switch: staff -> customer on the same client")
    res = admin.login("admin", "sumintra", "sumintrakraisin")
    check(res.status_code == 200, "re-login as admin rotates session id + token")
    res = admin.login("customer", "sophia")
    check(res.status_code == 200 and res.json()["user"]["role"] == "customer", "same browser switches role by logging in again")
    res = admin.get("/api/admin/overview.php")
    check(res.status_code == 403, "old admin rights are gone after switching role")
    res = admin.get("/api/orders/list.php?limit=5")
    check(res.status_code == 200 and all(o["customerUsername"] == "sophia" for o in res.json()["orders"]), "now sees only sophia's orders")

    print(f"\nALL {passed} API CHECKS PASSED")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except AssertionError as exc:
        print(f"\nFAILED: {exc}")
        sys.exit(1)
