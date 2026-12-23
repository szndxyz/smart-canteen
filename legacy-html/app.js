/* Smart Canteen — app.js
   Storefront logic: menu, cart, checkout, orders, staff dashboard.
   Everything persists in localStorage, so the app works without a backend.
   Open the page in two tabs (customer + Staff) to see live order sync. */

(function () {
  "use strict";

  var DATA = window.CANTEEN_DATA;
  var LS = {
    cart: "sc_cart_v1",
    orders: "sc_orders_v1",
    meta: "sc_meta_v1",
    customer: "sc_customer_v1"
  };

  var STATUS_FLOW = ["received", "preparing", "ready", "collected"];
  var STATUS_LABEL = {
    received: "Order received",
    preparing: "Preparing",
    ready: "Ready for pickup",
    collected: "Collected",
    cancelled: "Cancelled"
  };

  // ---------- helpers ----------
  function $(sel) { return document.querySelector(sel); }
  function $all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function money(n) { return DATA.currency + Number(n).toFixed(2); }
  function load(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full/blocked */ }
  }
  function uid(prefix) {
    return prefix + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function findItem(id) {
    for (var i = 0; i < DATA.items.length; i++) if (DATA.items[i].id === id) return DATA.items[i];
    return null;
  }
  function pad2(n) { return n < 10 ? "0" + n : "" + n; }
  function fmtTime(ts) {
    var d = new Date(ts);
    return pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  }
  function fmtDate(ts) {
    var d = new Date(ts);
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  }
  function isToday(ts) {
    var a = new Date(ts), b = new Date();
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  // ---------- state ----------
  var state = {
    cart: load(LS.cart, {}),          // { itemId: qty }
    orders: load(LS.orders, []),      // newest first
    meta: load(LS.meta, { nextToken: 101 }),
    customer: load(LS.customer, {}),  // last used name/phone/table
    category: "all",
    query: "",
    view: "menu"
  };

  function persistCart() { save(LS.cart, state.cart); }
  function persistOrders() { save(LS.orders, state.orders); }
  function persistMeta() { save(LS.meta, state.meta); }

  // ---------- cart math ----------
  function cartLines() {
    var lines = [];
    Object.keys(state.cart).forEach(function (id) {
      var item = findItem(id);
      var qty = state.cart[id];
      if (item && qty > 0) lines.push({ item: item, qty: qty, total: item.price * qty });
    });
    lines.sort(function (a, b) { return a.item.name.localeCompare(b.item.name); });
    return lines;
  }
  function cartTotals() {
    var lines = cartLines();
    var subtotal = lines.reduce(function (s, l) { return s + l.total; }, 0);
    var tax = Math.round(subtotal * DATA.taxRate * 100) / 100;
    return { lines: lines, subtotal: subtotal, tax: tax, total: subtotal + tax };
  }
  function cartQty() {
    return Object.keys(state.cart).reduce(function (s, id) {
      return s + Math.max(0, Number(state.cart[id]) || 0);
    }, 0);
  }

  // ---------- toast ----------
  var toastTimer = null;
  function toast(msg) {
    var el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2200);
  }

  // ======================================================
  // MENU
  // ======================================================
  function renderCategories() {
    var wrap = $("#categoryTabs");
    wrap.innerHTML = DATA.categories.map(function (c) {
      var count = c.id === "all" ? DATA.items.length : DATA.items.filter(function (i) { return i.category === c.id; }).length;
      return '<button class="cat-tab' + (state.category === c.id ? " active" : "") + '" data-cat="' + c.id + '">' +
        "<span>" + c.icon + "</span>" + esc(c.name) +
        '<span style="opacity:.6;font-weight:500">' + count + "</span>" +
        "</button>";
    }).join("");
  }

  function filteredItems() {
    var q = state.query.trim().toLowerCase();
    return DATA.items.filter(function (it) {
      if (state.category !== "all" && it.category !== state.category) return false;
      if (!q) return true;
      return (it.name + " " + it.desc + " " + it.category).toLowerCase().indexOf(q) !== -1;
    });
  }

  function renderMenu() {
    var grid = $("#menuGrid");
    var items = filteredItems();
    var activeCat = DATA.categories.filter(function (c) { return c.id === state.category; })[0];
    $("#menuTitle").textContent = activeCat && activeCat.id !== "all" ? activeCat.name + " Menu" : "Today's Menu";
    $("#menuCount").textContent = items.length + " item" + (items.length === 1 ? "" : "s");
    $("#menuEmpty").hidden = items.length > 0;

    grid.innerHTML = items.map(function (it) {
      var qty = state.cart[it.id] || 0;
      var control = qty > 0
        ? '<div class="stepper" aria-label="Quantity for ' + esc(it.name) + '">' +
            '<button data-action="dec" data-id="' + it.id + '" aria-label="Remove one ' + esc(it.name) + '">−</button>' +
            '<span class="qty">' + qty + "</span>" +
            '<button data-action="inc" data-id="' + it.id + '" aria-label="Add one ' + esc(it.name) + '">+</button>' +
          "</div>"
        : '<button class="add-btn" data-action="inc" data-id="' + it.id + '">+ Add</button>';

      return '<article class="card">' +
        '<div class="card-art" style="--art-a:' + it.art[0] + ';--art-b:' + it.art[1] + '">' +
          '<span class="badge ' + (it.veg ? "veg" : "nonveg") + '">' + (it.veg ? "● Veg" : "● Non-veg") + "</span>" +
          (it.hot ? '<span class="badge hot">Popular</span>' : "") +
          '<span class="food-emoji" aria-hidden="true">' + it.emoji + "</span>" +
        "</div>" +
        '<div class="card-body">' +
          "<h3>" + esc(it.name) + "</h3>" +
          "<p>" + esc(it.desc) + "</p>" +
          '<div class="card-meta">' +
            "<span>🔥 " + it.kcal + " kcal</span>" +
            "<span>⏱ " + esc(it.time) + "</span>" +
          "</div>" +
          '<div class="card-foot">' +
            '<span class="price">' + money(it.price) + "</span>" +
            control +
          "</div>" +
        "</div>" +
      "</article>";
    }).join("");
  }

  function renderCartBadge() {
    var n = cartQty();
    var badge = $("#cartCount");
    badge.textContent = n;
    badge.classList.remove("bump");
    void badge.offsetWidth; // restart animation
    badge.classList.add("bump");
  }

  // ======================================================
  // CART DRAWER
  // ======================================================
  function openCart() {
    $("#cartOverlay").hidden = false;
    $("#cartDrawer").classList.add("open");
    $("#cartDrawer").setAttribute("aria-hidden", "false");
    renderCart();
  }
  function closeCart() {
    $("#cartOverlay").hidden = true;
    $("#cartDrawer").classList.remove("open");
    $("#cartDrawer").setAttribute("aria-hidden", "true");
  }

  function renderCart() {
    var t = cartTotals();
    var list = $("#cartItems");
    $("#cartEmpty").hidden = t.lines.length > 0;
    $("#cartFoot").hidden = t.lines.length === 0;

    list.innerHTML = t.lines.map(function (l) {
      var it = l.item;
      return '<div class="cart-item">' +
        '<div class="cart-item-art" style="background:linear-gradient(135deg,' + it.art[0] + ',' + it.art[1] + ')">' + it.emoji + "</div>" +
        '<div class="cart-item-info">' +
          "<strong>" + esc(it.name) + "</strong>" +
          "<small>" + money(it.price) + " each · " + money(l.total) + "</small>" +
        "</div>" +
        '<div class="stepper">' +
          '<button data-action="dec" data-id="' + it.id + '" aria-label="Remove one">−</button>' +
          '<span class="qty">' + l.qty + "</span>" +
          '<button data-action="inc" data-id="' + it.id + '" aria-label="Add one">+</button>' +
        "</div>" +
      "</div>";
    }).join("");

    $("#billSubtotal").textContent = money(t.subtotal);
    $("#billTax").textContent = money(t.tax);
    $("#billTotal").textContent = money(t.total);
  }

  function changeQty(id, delta) {
    if (!findItem(id)) return;
    var next = (state.cart[id] || 0) + delta;
    if (next <= 0) delete state.cart[id]; else state.cart[id] = next;
    persistCart();
    renderMenu();
    renderCartBadge();
    if (!$("#cartDrawer").classList.contains("open")) renderCart();
    else renderCart();
  }

  // ======================================================
  // CHECKOUT
  // ======================================================
  function openCheckout() {
    if (cartLines().length === 0) { toast("Your cart is empty"); return; }
    closeCart();
    // prefill last customer info
    var f = $("#checkoutForm");
    if (state.customer.name) f.elements.name.value = state.customer.name;
    if (state.customer.phone) f.elements.phone.value = state.customer.phone;
    if (state.customer.table) f.elements.table.value = state.customer.table;
    syncTableRow();
    renderCheckoutSummary();
    $("#checkoutOverlay").hidden = false;
    $("#checkoutModal").hidden = false;
    setTimeout(function () { f.elements.name.focus(); }, 30);
  }
  function closeCheckout() {
    $("#checkoutOverlay").hidden = true;
    $("#checkoutModal").hidden = true;
  }

  function syncTableRow() {
    var type = ($("#checkoutForm").querySelector('input[name="orderType"]:checked') || {}).value || "dine-in";
    var tableRow = $("#tableRow");
    var input = tableRow.querySelector("input");
    tableRow.style.display = type === "dine-in" ? "" : "none";
    input.required = type === "dine-in";
  }

  function renderCheckoutSummary() {
    var t = cartTotals();
    var html = t.lines.map(function (l) {
      return '<div class="co-line"><span>' + esc(l.item.name) + " × " + l.qty + "</span><span>" + money(l.total) + "</span></div>";
    }).join("");
    html += '<div class="co-line"><span>Subtotal</span><span>' + money(t.subtotal) + "</span></div>";
    html += '<div class="co-line"><span>GST (5%)</span><span>' + money(t.tax) + "</span></div>";
    html += '<div class="co-line total"><span>Total payable</span><span>' + money(t.total) + "</span></div>";
    $("#checkoutSummary").innerHTML = html;
  }

  function nextToken() {
    var token = Number(state.meta.nextToken) || 101;
    // avoid colliding with an active token
    var active = state.orders.filter(function (o) { return o.status !== "collected" && o.status !== "cancelled"; })
      .map(function (o) { return o.token; });
    var guard = 0;
    while (active.indexOf(token) !== -1 && guard < 900) {
      token = token >= 999 ? 101 : token + 1;
      guard++;
    }
    var next = token >= 999 ? 101 : token + 1;
    state.meta.nextToken = next;
    persistMeta();
    return token;
  }

  function handlePlaceOrder(ev) {
    ev.preventDefault();
    var f = $("#checkoutForm");
    var name = f.elements.name.value.trim();
    var phone = f.elements.phone.value.trim();
    var orderType = f.querySelector('input[name="orderType"]:checked').value;
    var table = f.elements.table.value.trim();
    var pickupSlot = f.elements.pickupSlot.value;
    var payment = f.querySelector('input[name="payment"]:checked').value;
    var notes = f.elements.notes.value.trim();

    var ok = true;
    function flag(input, good) {
      input.classList.toggle("invalid", !good);
      if (!good) ok = false;
    }
    flag(f.elements.name, name.length >= 2);
    flag(f.elements.phone, /^[0-9]{10}$/.test(phone));
    if (orderType === "dine-in") flag(f.elements.table, table.length >= 1);

    var totals = cartTotals();
    if (totals.lines.length === 0) { toast("Your cart is empty"); return; }
    if (!ok) { toast("Please fix the highlighted fields"); return; }

    var order = {
      id: uid("ord"),
      token: nextToken(),
      createdAt: Date.now(),
      status: "received",
      statusAt: Date.now(),
      items: totals.lines.map(function (l) {
        return { id: l.item.id, name: l.item.name, emoji: l.item.emoji, price: l.item.price, qty: l.qty, art: l.item.art };
      }),
      subtotal: totals.subtotal,
      tax: totals.tax,
      total: totals.total,
      customer: { name: name, phone: phone },
      orderType: orderType,
      table: orderType === "dine-in" ? table : "",
      pickupSlot: pickupSlot,
      payment: payment,
      notes: notes,
      cancelled: false,
      history: [{ status: "received", at: Date.now() }]
    };

    state.orders.unshift(order);
    persistOrders();

    state.customer = { name: name, phone: phone, table: table };
    save(LS.customer, state.customer);

    state.cart = {};
    persistCart();

    closeCheckout();
    renderMenu();
    renderCartBadge();
    renderCart();
    renderOrders();
    renderStaff();

    showSuccess(order);
  }

  function showSuccess(order) {
    $("#successToken").textContent = "#" + order.token;
    var mode = order.orderType === "dine-in" ? "Dine-in · Table " + esc(order.table) : "Pickup · " + esc(order.pickupSlot);
    var pay = order.payment === "upi" ? "UPI at counter" : "Cash at counter";
    $("#successMeta").innerHTML =
      esc(order.customer.name) + " · " + mode + "<br />" +
      pay + " · " + money(order.total) + " · " + order.items.reduce(function (s, i) { return s + i.qty; }, 0) + " item(s)";
    $("#successOverlay").hidden = false;
    $("#successModal").hidden = false;
  }
  function closeSuccess() {
    $("#successOverlay").hidden = true;
    $("#successModal").hidden = true;
  }

  // ======================================================
  // ORDERS (customer)
  // ======================================================
  function statusChip(status) {
    return '<span class="status-chip ' + status + '">' + STATUS_LABEL[status] + "</span>";
  }

  function renderOrders() {
    var list = $("#ordersList");
    var orders = state.orders;
    $("#ordersEmpty").hidden = orders.length > 0;
    $("#ordersBadge").hidden = orders.length === 0;
    $("#ordersBadge").textContent = orders.length;

    list.innerHTML = orders.map(function (o) {
      var stepIdx = STATUS_FLOW.indexOf(o.status);
      var bars = "";
      if (o.status !== "cancelled") {
        for (var i = 0; i < STATUS_FLOW.length - 1; i++) {
          var cls = i < stepIdx ? "done" : (i === stepIdx ? "now" : "");
          bars += '<div class="seg ' + cls + '"></div>';
        }
      }
      var lines = o.items.map(function (it) {
        return '<div class="order-line"><span>' + it.emoji + " " + esc(it.name) + ' <span class="q">× ' + it.qty + "</span></span><span>" + money(it.price * it.qty) + "</span></div>";
      }).join("");
      var mode = o.orderType === "dine-in" ? "Dine-in · Table " + esc(o.table) : "Pickup · " + esc(o.pickupSlot);
      var pay = o.payment === "upi" ? "UPI at counter" : "Cash at counter";
      var when = fmtDate(o.createdAt) + ", " + fmtTime(o.createdAt);

      return '<article class="order-card" data-order="' + o.id + '">' +
        '<div class="order-top">' +
          '<div class="order-token">Token number<strong>#' + o.token + "</strong></div>" +
          statusChip(o.status) +
        "</div>" +
        (bars ? '<div class="order-progress">' + bars + "</div>" : "") +
        '<div class="order-lines">' + lines + "</div>" +
        '<div class="order-foot">' +
          "<span>" + mode + " · " + pay + " · " + when + "</span>" +
          "<span>Total <strong>" + money(o.total) + "</strong></span>" +
        "</div>" +
      "</article>";
    }).join("");
  }

  // ======================================================
  // STAFF
  // ======================================================
  function renderStaff() {
    var live = state.orders.filter(function (o) { return o.status !== "collected" && o.status !== "cancelled"; });
    // oldest first so kitchen works FIFO
    var queue = live.slice().sort(function (a, b) { return a.createdAt - b.createdAt; });
    var ready = live.filter(function (o) { return o.status === "ready"; });
    var todayOrders = state.orders.filter(function (o) { return isToday(o.createdAt) && o.status !== "cancelled"; });
    var todayRevenue = todayOrders.reduce(function (s, o) { return s + o.total; }, 0);

    $("#staffStats").innerHTML =
      '<div class="stat"><div class="num">' + live.length + '</div><div class="lbl">Live orders</div></div>' +
      '<div class="stat"><div class="num">' + ready.length + '</div><div class="lbl">Ready to serve</div></div>' +
      '<div class="stat"><div class="num">' + todayOrders.length + '</div><div class="lbl">Orders today</div></div>' +
      '<div class="stat"><div class="num">' + money(todayRevenue) + '</div><div class="lbl">Revenue today</div></div>';

    $("#staffEmpty").hidden = queue.length > 0;
    $("#staffUpdated").textContent = "Updated " + fmtTime(Date.now());

    $("#staffOrders").innerHTML = queue.map(function (o) {
      var lines = o.items.map(function (it) {
        return '<div class="sl"><span>' + it.emoji + " " + esc(it.name) + " × " + it.qty + "</span><span>" + money(it.price * it.qty) + "</span></div>";
      }).join("");

      var nextBtn = "";
      if (o.status === "received") nextBtn = '<button class="btn btn-primary small" data-staff="advance" data-id="' + o.id + '">Start preparing →</button>';
      else if (o.status === "preparing") nextBtn = '<button class="btn btn-green small" data-staff="advance" data-id="' + o.id + '">Mark ready →</button>';
      else if (o.status === "ready") nextBtn = '<button class="btn btn-green small" data-staff="advance" data-id="' + o.id + '">Mark collected ✓</button>';

      var mode = o.orderType === "dine-in" ? "Dine-in · Table " + esc(o.table) : "Pickup · " + esc(o.pickupSlot);
      return '<article class="staff-card ' + o.status + '">' +
        '<div class="sc-head">' +
          '<span class="sc-token">#' + o.token + "</span>" +
          statusChip(o.status) +
        "</div>" +
        '<div class="sc-customer">' + esc(o.customer.name) + " · " + esc(o.customer.phone) + "<br />" + mode + " · " + (o.payment === "upi" ? "UPI" : "Cash") + " · " + fmtTime(o.createdAt) + "</div>" +
        (o.notes ? '<div class="sc-notes">📝 ' + esc(o.notes) + "</div>" : "") +
        '<div class="sc-lines">' + lines + "</div>" +
        '<div class="sc-actions">' + nextBtn +
          '<button class="btn small btn-danger-ghost" data-staff="cancel" data-id="' + o.id + '">Cancel order</button>' +
        "</div>" +
      "</article>";
    }).join("");
  }

  function staffAdvance(id) {
    var order = state.orders.filter(function (o) { return o.id === id; })[0];
    if (!order) return;
    var idx = STATUS_FLOW.indexOf(order.status);
    if (idx === -1 || idx >= STATUS_FLOW.length - 1) return;
    order.status = STATUS_FLOW[idx + 1];
    order.statusAt = Date.now();
    order.history.push({ status: order.status, at: order.statusAt });
    persistOrders();
    renderOrders();
    renderStaff();
    toast("#" + order.token + " → " + STATUS_LABEL[order.status]);
  }

  function staffCancel(id) {
    var order = state.orders.filter(function (o) { return o.id === id; })[0];
    if (!order || order.status === "collected" || order.status === "cancelled") return;
    if (!window.confirm("Cancel order #" + order.token + " (" + order.customer.name + ")?")) return;
    order.status = "cancelled";
    order.statusAt = Date.now();
    order.history.push({ status: "cancelled", at: order.statusAt });
    persistOrders();
    renderOrders();
    renderStaff();
    toast("Order #" + order.token + " cancelled");
  }

  // ======================================================
  // VIEW SWITCHING
  // ======================================================
  function switchView(name) {
    state.view = name;
    $all(".nav-btn").forEach(function (b) { b.classList.toggle("active", b.dataset.view === name); });
    $all(".view").forEach(function (v) { v.classList.toggle("active", v.id === "view-" + name); });
    if (name === "orders") renderOrders();
    if (name === "staff") renderStaff();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // ======================================================
  // EVENTS
  // ======================================================
  function bindEvents() {
    // search
    $("#searchInput").addEventListener("input", function (e) {
      state.query = e.target.value;
      if (state.view !== "menu") switchView("menu");
      renderMenu();
    });
    $("#clearSearchBtn").addEventListener("click", function () {
      $("#searchInput").value = "";
      state.query = "";
      renderMenu();
    });

    // category tabs
    $("#categoryTabs").addEventListener("click", function (e) {
      var btn = e.target.closest(".cat-tab");
      if (!btn) return;
      state.category = btn.dataset.cat;
      renderCategories();
      renderMenu();
    });

    // add/remove buttons (menu grid + cart list) — event delegation
    document.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-action]");
      if (!btn) return;
      var id = btn.dataset.id;
      if (btn.dataset.action === "inc") changeQty(id, 1);
      else if (btn.dataset.action === "dec") changeQty(id, -1);
    });

    // navigation
    $all(".nav-btn").forEach(function (b) {
      b.addEventListener("click", function () { switchView(b.dataset.view); });
    });
    $("#brandBtn").addEventListener("click", function () { switchView("menu"); });
    $("#heroMenuBtn").addEventListener("click", function () {
      var grid = $("#categoryTabs");
      if (grid) grid.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    $("#heroOrdersBtn").addEventListener("click", function () { switchView("orders"); });
    $("#ordersGoMenuBtn").addEventListener("click", function () { switchView("menu"); });

    // cart drawer
    $("#openCartBtn").addEventListener("click", openCart);
    $("#closeCartBtn").addEventListener("click", closeCart);
    $("#cartOverlay").addEventListener("click", closeCart);
    $("#cartBrowseBtn").addEventListener("click", function () { closeCart(); switchView("menu"); });
    $("#checkoutBtn").addEventListener("click", openCheckout);

    // checkout modal
    $("#checkoutOverlay").addEventListener("click", closeCheckout);
    $("#closeCheckoutBtn").addEventListener("click", closeCheckout);
    $("#checkoutForm").addEventListener("submit", handlePlaceOrder);
    $all('#checkoutForm input[name="orderType"]').forEach(function (r) {
      r.addEventListener("change", syncTableRow);
    });
    // live-clear invalid highlight as user types
    $("#checkoutForm").addEventListener("input", function (e) {
      if (e.target.classList) e.target.classList.remove("invalid");
    });

    // success modal
    $("#successOverlay").addEventListener("click", closeSuccess);
    $("#successTrackBtn").addEventListener("click", function () {
      closeSuccess();
      switchView("orders");
    });
    $("#successNewBtn").addEventListener("click", function () {
      closeSuccess();
      switchView("menu");
    });

    // staff actions
    $("#staffOrders").addEventListener("click", function (e) {
      var btn = e.target.closest("[data-staff]");
      if (!btn) return;
      if (btn.dataset.staff === "advance") staffAdvance(btn.dataset.id);
      else if (btn.dataset.staff === "cancel") staffCancel(btn.dataset.id);
    });

    // clear history (only finished orders)
    $("#clearOrdersBtn").addEventListener("click", function () {
      var finished = state.orders.filter(function (o) { return o.status === "collected" || o.status === "cancelled"; });
      if (finished.length === 0) { toast("No completed orders to clear"); return; }
      if (!window.confirm("Remove " + finished.length + " completed/cancelled order(s) from history?")) return;
      state.orders = state.orders.filter(function (o) { return o.status !== "collected" && o.status !== "cancelled"; });
      persistOrders();
      renderOrders();
      renderStaff();
      toast("History cleared");
    });

    // keyboard: Esc closes everything
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (!$("#successModal").hidden) return closeSuccess();
      if (!$("#checkoutModal").hidden) return closeCheckout();
      if ($("#cartDrawer").classList.contains("open")) return closeCart();
    });

    // live sync across tabs (customer tab <-> staff tab on the same browser)
    window.addEventListener("storage", function (e) {
      if (e.key === LS.orders) {
        state.orders = load(LS.orders, []);
        renderOrders();
        renderStaff();
      } else if (e.key === LS.meta) {
        state.meta = load(LS.meta, state.meta);
      } else if (e.key === LS.cart) {
        state.cart = load(LS.cart, {});
        renderMenu();
        renderCartBadge();
        renderCart();
      }
    });

    // keep staff "updated" clock + today stats fresh
    setInterval(function () {
      if (state.view === "staff") {
        $("#staffUpdated").textContent = "Updated " + fmtTime(Date.now());
      }
    }, 30000);
  }

  // ======================================================
  // INIT
  // ======================================================
  function init() {
    renderCategories();
    renderMenu();
    renderCartBadge();
    renderCart();
    renderOrders();
    renderStaff();
    bindEvents();

    var hint = $("#netHint");
    if (hint && location.origin && location.origin !== "null") {
      hint.textContent = "Served from " + location.host;
    }

    // friendly deep-link: index.html#staff jumps to staff view
    if (location.hash === "#staff") switchView("staff");
    else if (location.hash === "#orders") switchView("orders");
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
