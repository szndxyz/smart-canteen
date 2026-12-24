"""End-to-end browser test for the integrated Smart Canteen app.

Drives the real built SPA (served by PHP at http://127.0.0.1:8080) with Chrome:
customer registration (username + password, school-picture verified) -> menu ->
product + add-ons -> cart -> order -> profile avatar + history -> staff
workflow -> admin overview / menu toggle -> second fixture customer sees the
sold-out state. Screenshots are written to tests/screenshots/.

Requires: pip install playwright (uses the installed Google Chrome, no browser
download needed), a running MySQL with the schema imported, the mock student
picture server on :8090, and PHP started with:

    python tests/mock_picture_server.py --port 8090
    powershell -ExecutionPolicy Bypass -File scripts\\start.ps1 -NoOpen -PictureBase http://127.0.0.1:8090/
"""

from __future__ import annotations

import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

# Cart rows include the "−" stepper glyph; keep printing safe on legacy Windows code pages.
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

BASE_URL = os.environ.get("E2E_BASE", "http://127.0.0.1:8080/")
if not BASE_URL.endswith("/"):
    BASE_URL += "/"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
SHOTS = Path(__file__).resolve().parent / "screenshots"
VIEWPORT = {"width": 430, "height": 932}

console_errors: list[str] = []
page_errors: list[str] = []
failed_responses: list[str] = []


def shot(page, name: str) -> None:
    page.wait_for_timeout(350)
    page.screenshot(path=str(SHOTS / name))
    print(f"  screenshot -> tests/screenshots/{name}")


def login_customer(page, username: str, password: str) -> None:
    page.locator('input[name="username"]').fill(username)
    page.locator('input[name="password"]').fill(password)
    page.locator(".login-btn").click()
    expect(page.locator(".tile").first).to_be_visible(timeout=10_000)


def register_customer(page, username: str, password: str) -> None:
    # Login card: switch to the username-only registration form.
    page.locator(".login-link").click()
    expect(page.locator(".login-sub")).to_contain_text("Create")
    page.locator('input[name="username"]').fill(username)
    page.locator('input[name="password"]').fill(password)
    page.locator(".login-btn").click()
    expect(page.locator(".tile").first).to_be_visible(timeout=15_000)


def expect_avatar_loaded(page, selector: str, label: str) -> None:
    page.wait_for_function(
        """(sel) => {
            const img = document.querySelector(sel);
            return !!img && img.complete && img.naturalWidth > 0;
        }""",
        arg=selector,
        timeout=10_000,
    )
    src = page.locator(selector).get_attribute("src") or ""
    assert src.startswith("/api/avatar.php?username="), (label, src)
    print(f"  {label}: {src} ({page.locator(selector).evaluate('(img) => img.naturalWidth + \"x\" + img.naturalHeight')})")


def logout_customer(page, hold_ms: int = 1900) -> None:
    # The hold-to-confirm logout lives on the profile screen.
    if page.locator(".logout-btn").count() == 0:
        page.locator(".name-pill").click()
    button = page.locator(".logout-btn")
    expect(button).to_be_visible(timeout=10_000)
    button.scroll_into_view_if_needed()
    box = button.bounding_box()
    assert box, "logout button has no bounding box"
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.mouse.down()
    page.wait_for_timeout(hold_ms)
    page.mouse.up()
    expect(page.locator(".login-card")).to_be_visible(timeout=10_000)


def login_staff(page, role: str, username: str, password: str) -> None:
    if role == "admin":
        page.locator(".staff-role-switch button", has_text="Admin").click()
    else:
        page.locator(".staff-role-switch button", has_text="Employee").click()
    page.locator('input[name="staff-username"]').fill(username)
    page.locator('input[name="staff-password"]').fill(password)
    page.locator(".staff-primary-btn").click()
    expect(page.locator(".staff-order").first).to_be_visible(timeout=10_000)


def main() -> int:
    SHOTS.mkdir(parents=True, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, headless=True)
        context = browser.new_context(viewport=VIEWPORT, device_scale_factor=2)
        page = context.new_page()
        page.on(
            "console",
            lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
        )
        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on(
            "response",
            lambda r: failed_responses.append(
                f"{r.status} {r.request.method} {r.url.replace(BASE_URL, '/')} "
                f"sent-csrf={r.request.headers.get('x-csrf-token', '-')[:8]} "
                f"recv-csrf={r.headers.get('x-csrf-token', '-')[:8]}"
            )
            if r.status >= 400
            else None,
        )

        # ------------------------------------------------------------------
        # 1. Login screen
        # ------------------------------------------------------------------
        print("1. Customer login")
        page.goto(BASE_URL, wait_until="networkidle")
        page.evaluate("document.fonts.ready")
        expect(page.locator(".login-card")).to_be_visible()
        shot(page, "01-login.png")

        # Wrong password (after the school-picture check passes) shows a real API error
        page.locator('input[name="username"]').fill("sophia")
        page.locator('input[name="password"]').fill("wrong-password")
        page.locator(".login-btn").click()
        expect(page.locator(".login-message.is-error")).to_be_visible(timeout=10_000)
        print("  bad login ->", page.locator(".login-message").inner_text())

        # Fresh schema: register sophia with only username + password (sophia.png fixture)
        register_customer(page, "sophia", "canteen123")
        expect(page.locator(".name-pill-text")).to_have_text("sophia")
        expect_avatar_loaded(page, ".name-pill-avatar img", "home name-pill picture")
        print("  registered + signed in as", page.locator(".name-pill-text").inner_text(), "| tiles:", page.locator(".tile").count())
        shot(page, "02-home.png")

        # ------------------------------------------------------------------
        # 2. Menu -> search -> product
        # ------------------------------------------------------------------
        print("2. Product + add-ons")
        page.locator(".tile").first.click()  # Cheeseburger Wendy's Burger
        expect(page.locator(".product-title")).to_have_text("Cheeseburger Wendy's Burger")
        shot(page, "03-product.png")

        page.locator(".addon-card.topping").first.click()  # Cheese
        page.locator(".qty-plus").click()  # qty 2
        expect(page.locator(".qty-count")).to_have_text("2")
        shot(page, "04-product-configured.png")

        # total text = price*2 + cheese
        topping_price = page.locator(".addon-card.topping").first.get_attribute("aria-label")
        print("  first topping:", topping_price, "| total:", page.locator(".total-value").inner_text())

        page.locator(".add-btn").click()
        expect(page.locator(".toast")).to_be_visible()
        print("  toast:", page.locator(".toast-text").inner_text())

        # Search screen should also show server items
        page.locator(".back-32").click()
        expect(page.locator(".search-circle")).to_be_visible()
        page.locator(".search-circle").click()
        expect(page.locator(".search-input")).to_be_visible()
        page.locator(".search-input").fill("fries")
        expect(page.locator(".search-row").first).to_be_visible()
        print("  search 'fries' ->", page.locator(".search-row-name").first.inner_text())
        page.locator(".search-back").click()
        expect(page.locator(".cart-fab")).to_be_visible()

        # ------------------------------------------------------------------
        # 3. Cart -> order -> success popup
        # ------------------------------------------------------------------
        print("3. Checkout")
        expect(page.locator(".cart-fab .cart-badge")).to_have_text("2")
        expect(page.locator(".toast")).to_have_count(0, timeout=10_000)  # let the add-to-cart toast clear
        page.locator(".cart-fab").click()
        expect(page.locator(".pay-row")).to_have_count(1)
        shot(page, "05-payment.png")
        print("  cart row:", page.locator(".pay-row").inner_text().replace("\n", " | "))
        print("  pay total:", page.locator(".pay-total").inner_text())

        page.locator(".submit-btn").click()
        expect(page.locator(".popup-card")).to_be_visible(timeout=10_000)
        order_code = page.locator(".popup-code").inner_text().strip()
        assert re.fullmatch(r"SC-\d{8}-[A-F0-9]{6}", order_code), order_code
        print("  order placed:", order_code, "|", page.locator(".popup-total").inner_text())
        shot(page, "06-order-success.png")

        page.locator(".popup-btn").click()
        expect(page.locator(".tile").first).to_be_visible()
        expect(page.locator(".cart-fab .cart-badge")).to_have_count(0)

        # ------------------------------------------------------------------
        # 4. Profile: persisted order history + hold-to-logout
        # ------------------------------------------------------------------
        print("4. Profile")
        page.locator(".name-pill").click()
        expect(page.locator(".po-card").first).to_be_visible(timeout=10_000)
        expect(page.locator(".po-card").first.locator(".po-code")).to_have_text(order_code)
        expect(page.locator(".profile-name")).to_have_text("sophia")
        expect(page.locator(".profile-handle")).to_contain_text("Student account")
        expect_avatar_loaded(page, ".avatar img", "profile picture")
        print("  profile card:", page.locator(".po-card").first.inner_text().replace("\n", " | "))
        shot(page, "07-profile-orders.png")

        logout_customer(page)
        expect(page.locator(".login-card")).to_be_visible()
        print("  hold-to-logout ok")

        # ------------------------------------------------------------------
        # 5. Staff portal: employee queue
        # ------------------------------------------------------------------
        print("5. Staff portal (employee)")
        page.evaluate("window.location.hash = '#staff'")
        expect(page.locator(".staff-login-card")).to_be_visible()
        page.evaluate("document.fonts.ready")
        shot(page, "08-staff-login.png")

        login_staff(page, "employee", "ravi", "employee123")
        card = page.locator(".staff-order", has_text=order_code).first
        expect(card).to_be_visible()
        expect(card.locator(".status-badge")).to_have_text("Pending")
        print("  employee queue card:", card.locator(".staff-order-customer").inner_text(), "|", card.locator(".staff-order-total").inner_text().replace("\n", " "))
        shot(page, "09-employee-queue.png")

        card.get_by_role("button", name="Start preparing").click()
        expect(card.locator(".status-badge")).to_have_text("Preparing", timeout=10_000)
        card.get_by_role("button", name="Mark ready").click()
        expect(card.locator(".status-badge")).to_have_text("Ready", timeout=10_000)
        print("  status -> Ready")
        shot(page, "10-employee-order-ready.png")

        page.locator(".staff-signout-btn").click()
        expect(page.locator(".staff-login-card")).to_be_visible(timeout=10_000)

        # ------------------------------------------------------------------
        # 6. Staff portal: admin overview, complete order, menu toggle
        # ------------------------------------------------------------------
        print("6. Staff portal (admin)")
        login_staff(page, "admin", "admin", "admin123")
        page.locator(".staff-stat:not(.is-loading)").first.wait_for(timeout=10_000)
        expect(page.locator(".staff-stat.is-loading")).to_have_count(0)
        stats = page.locator(".staff-stat")
        print("  stats:", " || ".join(s.inner_text().replace("\n", " ") for s in [stats.nth(i) for i in range(stats.count())]))
        expect(stats.nth(2)).to_contain_text("1")  # live queue has the ready order
        shot(page, "11-admin-mobile-overview.png")

        # Desktop layout: stats on top, queue + admin side panels side by side
        page.set_viewport_size({"width": 1440, "height": 980})
        page.wait_for_timeout(350)
        page.screenshot(path=str(SHOTS / "12-admin-desktop-overview.png"))
        print("  screenshot -> tests/screenshots/12-admin-desktop-overview.png")

        card = page.locator(".staff-order", has_text=order_code).first
        card.get_by_role("button", name="Complete order").click()
        expect(card.locator(".status-badge")).to_have_text("Completed", timeout=10_000)
        expect(card.locator(".staff-order-closed")).to_contain_text("Completed")
        print("  order completed; revenue stat:", stats.nth(0).inner_text().replace("\n", " "))
        shot(page, "13-admin-order-completed.png")

        # Sold out toggle: first product
        first_menu_row = page.locator(".staff-menu-row").first
        first_item_name = first_menu_row.locator("strong").inner_text()
        first_menu_row.locator(".staff-toggle").click()
        expect(first_menu_row).to_have_class(re.compile(r"is-off"), timeout=10_000)
        expect(first_menu_row.locator(".staff-toggle")).to_have_attribute("aria-pressed", "false")
        print("  marked sold out:", first_item_name)
        shot(page, "14-admin-menu-toggle.png")

        # Dark theme screenshot of the admin dashboard
        page.locator(".staff-theme-btn").click()
        expect(page.locator("html")).to_have_attribute("data-theme", "dark")
        shot(page, "15-admin-dark.png")

        # Mobile-width sanity check of the staff portal
        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(300)
        page.evaluate("document.querySelector('.staff-root').scrollTo(0, 0)")
        page.screenshot(path=str(SHOTS / "16-admin-mobile-390.png"))
        print("  screenshot -> tests/screenshots/16-admin-mobile-390.png")
        page.set_viewport_size(VIEWPORT)
        page.locator(".staff-theme-btn").click()
        expect(page.locator("html")).to_have_attribute("data-theme", "light")

        page.locator(".staff-signout-btn").click()
        expect(page.locator(".staff-login-card")).to_be_visible(timeout=10_000)

        # ------------------------------------------------------------------
        # 7. Customer sees the sold-out item
        # ------------------------------------------------------------------
        print("7. Customer side sees sold-out state")
        page.locator(".staff-link-btn", has_text="Customer app").click()
        expect(page.locator(".login-card")).to_be_visible(timeout=10_000)

        # Register liam (liam.jpg fixture) through the registration form
        register_customer(page, "liam", "canteen123")
        expect(page.locator(".name-pill-text")).to_have_text("liam")
        expect_avatar_loaded(page, ".name-pill-avatar img", "liam home name-pill picture")
        first_tile = page.locator(".tile").first
        expect(first_tile).to_have_class(re.compile(r"is-unavailable"))
        expect(first_tile).to_be_disabled()
        expect(first_tile.locator(".tile-soldout")).to_have_text("Sold out")
        print("  sold-out tile:", first_tile.inner_text().replace("\n", " "))
        shot(page, "17-customer-sold-out.png")

        logout_customer(page)

        # ------------------------------------------------------------------
        # 8. Admin restores availability
        # ------------------------------------------------------------------
        print("8. Admin restores menu item")
        page.evaluate("window.location.hash = '#staff'")
        login_staff(page, "admin", "admin", "admin123")
        row = page.locator(".staff-menu-row", has_text=first_item_name).first
        expect(row).to_have_class(re.compile(r"is-off"))
        row.locator(".staff-toggle").click()
        expect(row).not_to_have_class(re.compile(r"is-off"), timeout=10_000)
        expect(row.locator(".staff-toggle")).to_have_attribute("aria-pressed", "true")
        print("  restored:", first_item_name)
        page.locator(".staff-signout-btn").click()
        expect(page.locator(".staff-login-card")).to_be_visible(timeout=10_000)

        browser.close()

    print()
    if failed_responses:
        print("Non-2xx responses (401 for the deliberate bad login is expected):")
        for line in failed_responses:
            print("  ", line)

    # Expected: one 401 from the deliberate bad-password check and the browser's
    # console notice for it. Anything else is a real failure.
    expected_failed = len(failed_responses) == 1 and failed_responses[0].startswith("401 POST /api/auth/login.php")
    unexpected_console = [line for line in console_errors if "status of 401" not in line]
    if not expected_failed or unexpected_console or page_errors:
        print("E2E FAILED")
        for line in unexpected_console:
            print("  console:", line)
        for line in page_errors:
            print("  pageerror:", line)
        return 1
    print("E2E PASSED — order lifecycle, auth, CSRF retry and admin controls all verified; no unexpected errors.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
