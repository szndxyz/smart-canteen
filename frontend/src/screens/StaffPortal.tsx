import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import {
  ApiError,
  NEXT_STATUSES,
  ORDER_STATUSES,
  STATUS_LABEL,
  api,
  errorMessage,
  formatClock,
  formatDay,
  type AdminOverview,
  type Order,
  type OrderStatus,
  type User,
} from "../api";
import { money } from "../cart";
import { HoldToConfirmButton } from "../components/HoldToConfirmButton";
import FeedbackPopup, { type PopupPhase } from "../components/FeedbackPopup";
import type { Theme } from "../components/ThemeToggle";

type StaffRole = "employee" | "admin";

type CancelPopup =
  | { stage: "confirm"; order: Order }
  | { stage: "loading"; order: Order }
  | { stage: "success"; order: Order }
  | { stage: "error"; order: Order; error: string };

type Props = {
  user: User | null;
  theme: Theme;
  onToggleTheme: () => void;
  onStaffLogin: (role: StaffRole, username: string, password: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onExit: () => void;
};

const ACTION_LABEL: Record<OrderStatus, string> = {
  pending: "Reopen",
  preparing: "Start preparing",
  ready: "Mark ready",
  completed: "Complete order",
  cancelled: "Cancel",
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function ThemeButton({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  const dark = theme === "dark";
  return (
    <button
      type="button"
      className="staff-theme-btn"
      onClick={onToggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      <span className={"theme-icon " + (dark ? "theme-sun" : "theme-moon")} aria-hidden="true" />
    </button>
  );
}

function Brand() {
  return (
    <div className="staff-brand">
      <span className="staff-brand-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path
            fill="currentColor"
            d="M4.2 3h15.6l1.9 6.1a2.7 2.7 0 0 1-4.6 1.6 2.7 2.7 0 0 1-4.1 0 2.7 2.7 0 0 1-4.1 0 2.7 2.7 0 0 1-4.6-1.6L4.2 3z"
          />
          <path
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
            strokeLinecap="round"
            d="M5 12.4V20.5h5.2V15h3.6v5.5H19v-8.1"
          />
        </svg>
      </span>
      <div>
        <strong>Smart Canteen</strong>
        <span>Staff portal</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Staff sign-in (employee / admin)
// ---------------------------------------------------------------------------
function StaffLogin({
  theme,
  onToggleTheme,
  onStaffLogin,
  onExit,
}: Omit<Props, "onLogout">) {
  const [role, setRole] = useState<StaffRole>("employee");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (!username.trim() || !password) {
      setError("Enter both your username and password.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onStaffLogin(role, username.trim(), password);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="staff-root staff-login-root">
      <header className="staff-topbar">
        <Brand />
        <div className="staff-topbar-actions">
          <button type="button" className="staff-link-btn" onClick={onExit}>
            ← Customer app
          </button>
          <ThemeButton theme={theme} onToggle={onToggleTheme} />
        </div>
      </header>

      <main className="staff-login-wrap">
        <section className="staff-login-card">
          <h1>Staff sign in</h1>

          <div className="staff-role-switch" role="tablist" aria-label="Staff role">
            <button
              type="button"
              role="tab"
              aria-selected={role === "employee"}
              className={role === "employee" ? "is-active" : ""}
              onClick={() => {
                setRole("employee");
                setError("");
              }}
            >
              Employee
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={role === "admin"}
              className={role === "admin" ? "is-active" : ""}
              onClick={() => {
                setRole("admin");
                setError("");
              }}
            >
              Admin
            </button>
          </div>

          <form className="staff-form" onSubmit={submit} noValidate>
            <label className="staff-field">
              <span>Username</span>
              <input
                name="staff-username"
                value={username}
                onChange={(event) => setUsername(event.target.value.replace(/\s/g, ""))}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={50}
                placeholder="Username"
              />
            </label>
            <label className="staff-field">
              <span>Password</span>
              <input
                name="staff-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                maxLength={72}
                placeholder="Password"
              />
            </label>

            <p className="staff-form-error" role={error ? "alert" : undefined}>
              {error}
            </p>

            <button type="submit" className="staff-primary-btn" disabled={busy}>
              {busy ? "Signing in…" : `Sign in as ${role === "employee" ? "employee" : "admin"}`}
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}

// ---------------------------------------------------------------------------
// One order card with workflow actions
// ---------------------------------------------------------------------------
function OrderCard({
  order,
  updatingId,
  onStatus,
  onCancel,
}: {
  order: Order;
  updatingId: number | null;
  onStatus: (orderId: number, status: OrderStatus) => void;
  onCancel: (order: Order) => void;
}) {
  const next = NEXT_STATUSES[order.status];
  const primary = next.filter((status) => status !== "cancelled");
  const canCancel = next.includes("cancelled");
  const busy = updatingId === order.id;
  const disabled = updatingId !== null;

  return (
    <article className={`staff-order is-${order.status}`}>
      <div className="staff-order-head">
        <div className="staff-order-id">
          <span className="staff-order-code">{order.code}</span>
          <span className="staff-order-time">
            {formatDay(order.createdAt)} · {formatClock(order.createdAt)}
          </span>
        </div>
        <span className={`status-badge is-${order.status}`}>{STATUS_LABEL[order.status]}</span>
      </div>

      <p className="staff-order-customer">
        for <strong>@{order.customerUsername}</strong>
      </p>

      <ul className="staff-order-lines">
        {order.items.map((line, index) => (
          <li key={`${order.id}-${index}`}>
            <span className="staff-line-qty">{line.qty}×</span>
            <span className="staff-line-name">
              {line.name}
              {line.addons.length > 0 && (
                <small>{line.addons.map((addon) => addon.name).join(", ")}</small>
              )}
            </span>
            <span className="staff-line-price">${money(line.lineTotal)}</span>
          </li>
        ))}
      </ul>

      <div className="staff-order-foot">
        <div className="staff-order-total">
          <span>Total</span>
          <strong>${money(order.total)}</strong>
        </div>
        <div className="staff-order-actions">
          {primary.map((status) => (
            <button
              key={status}
              type="button"
              className={"staff-action-btn" + (status === "completed" ? " is-done" : "")}
              onClick={() => onStatus(order.id, status)}
              disabled={disabled}
            >
              {busy ? "Saving…" : ACTION_LABEL[status]}
            </button>
          ))}
          {canCancel && (
            <button
              type="button"
              className="staff-action-btn is-cancel"
              onClick={() => onCancel(order)}
              disabled={disabled}
            >
              Cancel
            </button>
          )}
          {next.length === 0 && (
            <span className="staff-order-closed">
              {order.status === "completed" ? "Completed" : "Cancelled"}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Employee / admin dashboard
// ---------------------------------------------------------------------------
function StaffDashboard({
  user,
  theme,
  onToggleTheme,
  onLogout,
  onExit,
}: Omit<Props, "onStaffLogin"> & { user: User }) {
  const admin = user.role === "admin";

  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState("");
  const [actionError, setActionError] = useState("");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [overviewError, setOverviewError] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [filter, setFilter] = useState<OrderStatus | "all">("all");
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [menuBusy, setMenuBusy] = useState<string | null>(null);
  const [menuError, setMenuError] = useState("");
  const [cancelPopup, setCancelPopup] = useState<CancelPopup | null>(null);

  const refreshOrders = useCallback(
    async (silent = false) => {
      if (!silent) setOrdersLoading(true);
      try {
        const result = await api.listOrders(100);
        setOrders(result.orders);
        setOrdersError("");
        setLastUpdated(new Date());
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await onLogout();
          return;
        }
        setOrdersError(errorMessage(err));
      } finally {
        setOrdersLoading(false);
      }
    },
    [onLogout],
  );

  const refreshOverview = useCallback(
    async (silent = false) => {
      if (!admin) return;
      if (!silent) setOverviewError("");
      try {
        const data = await api.overview();
        setOverview(data);
        setOverviewError("");
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await onLogout();
          return;
        }
        if (!silent) setOverviewError(errorMessage(err));
      }
    },
    [admin, onLogout],
  );

  useEffect(() => {
    void refreshOrders();
    void refreshOverview();
  }, [refreshOrders, refreshOverview]);

  // Lightweight real-time feel: poll the queue every 8 s while the tab is visible.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshOrders(true);
        void refreshOverview(true);
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [refreshOrders, refreshOverview]);

  const changeStatus = async (orderId: number, status: OrderStatus) => {
    if (updatingId !== null) return;
    setUpdatingId(orderId);
    setActionError("");
    try {
      const result = await api.updateOrderStatus(orderId, status);
      setOrders((prev) => prev.map((order) => (order.id === orderId ? result.order : order)));
      setLastUpdated(new Date());
      void refreshOverview(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await onLogout();
        return;
      }
      setActionError(errorMessage(err));
      void refreshOrders(true);
    } finally {
      setUpdatingId(null);
    }
  };

  // Cancel goes through an in-app popup: confirm -> DashRing -> tick or X -> text.
  const confirmCancel = async (order: Order) => {
    if (updatingId !== null) return;
    setCancelPopup({ stage: "loading", order });
    setActionError("");
    try {
      const result = await api.updateOrderStatus(order.id, "cancelled");
      setOrders((prev) => prev.map((item) => (item.id === order.id ? result.order : item)));
      setLastUpdated(new Date());
      void refreshOverview(true);
      setCancelPopup({ stage: "success", order: result.order });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await onLogout();
        return;
      }
      setCancelPopup({ stage: "error", order, error: errorMessage(err) });
      void refreshOrders(true);
    }
  };

  const toggleMenu = async (itemId: string, available: boolean) => {
    if (menuBusy !== null) return;
    setMenuBusy(itemId);
    setMenuError("");
    try {
      const result = await api.setMenuAvailability(itemId, available);
      setOverview((prev) =>
        prev
          ? {
              ...prev,
              menu: prev.menu.map((item) =>
                item.id === itemId ? { ...item, available: result.item.available } : item,
              ),
            }
          : prev,
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await onLogout();
        return;
      }
      setMenuError(errorMessage(err));
    } finally {
      setMenuBusy(null);
    }
  };

  const counts = useMemo(() => {
    const base: Record<OrderStatus | "all", number> = {
      all: orders.length,
      pending: 0,
      preparing: 0,
      ready: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const order of orders) base[order.status] += 1;
    return base;
  }, [orders]);

  const visibleOrders = useMemo(
    () => (filter === "all" ? orders : orders.filter((order) => order.status === filter)),
    [orders, filter],
  );

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = user.name.split(/\s+/)[0] || user.name;
  const todayLabel = new Date().toLocaleDateString([], {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <div className="staff-root">
      <header className="staff-topbar">
        <Brand />
        <div className="staff-topbar-actions">
          <div className="staff-user">
            <span className="staff-user-avatar">{initials(user.name)}</span>
            <div>
              <strong>{user.name}</strong>
            </div>
          </div>
          <button
            type="button"
            className="staff-link-btn"
            onClick={onExit}
            aria-label="Open the customer app"
          >
            <span className="staff-link-long">Customer app ↗</span>
            <span className="staff-link-short" aria-hidden="true">
              App ↗
            </span>
          </button>
          <ThemeButton theme={theme} onToggle={onToggleTheme} />
          <HoldToConfirmButton className="staff-signout-btn" onConfirm={() => void onLogout()}>
            Sign out
          </HoldToConfirmButton>
        </div>
      </header>

      <main className="staff-main">
        <section className="staff-hero">
          <div>
            <p className="staff-kicker">{admin ? "Admin overview" : "Kitchen queue"}</p>
            <h1>
              {greeting}, {firstName}.
            </h1>
          </div>
          <div className="staff-hero-side">
            <span className="staff-role-chip">{admin ? "Admin" : "Employee"}</span>
            <span>{todayLabel}</span>
          </div>
        </section>

        {admin && (
          <>
            {overviewError && !overview && (
              <div className="staff-inline-error" role="alert">
                {overviewError}
                <button type="button" onClick={() => void refreshOverview()}>
                  Retry
                </button>
              </div>
            )}
            {!overview && !overviewError && (
              <div className="staff-stats">
                {[0, 1, 2, 3].map((index) => (
                  <div className="staff-stat is-loading" key={index}>
                    <span className="staff-skeleton w-40" />
                    <span className="staff-skeleton w-70" />
                    <span className="staff-skeleton w-55" />
                  </div>
                ))}
              </div>
            )}
            {overview && (
              <div className="staff-stats">
                <div className="staff-stat">
                  <span className="staff-stat-label">Today’s order value</span>
                  <strong>${money(overview.stats.revenueToday)}</strong>
                </div>
                <div className="staff-stat">
                  <span className="staff-stat-label">Total order value</span>
                  <strong>${money(overview.stats.revenueTotal)}</strong>
                </div>
                <div className="staff-stat">
                  <span className="staff-stat-label">Live queue</span>
                  <strong>{overview.stats.activeOrders}</strong>
                </div>
                <div className="staff-stat">
                  <span className="staff-stat-label">Customer accounts</span>
                  <strong>{overview.users.counts.customers}</strong>
                </div>
              </div>
            )}
          </>
        )}

        <div className={admin ? "staff-columns" : ""}>
          <section className="staff-panel staff-orders-panel">
            <div className="staff-panel-head">
              <div>
                <p className="staff-eyebrow">Live orders</p>
                <h2>Order queue</h2>
              </div>
              <div className="staff-refresh">
                <span>{lastUpdated ? `Updated ${formatClock(lastUpdated.toISOString())}` : ""}</span>
                <button
                  type="button"
                  className="staff-secondary-btn"
                  onClick={() => {
                    void refreshOrders();
                    if (admin) void refreshOverview(true);
                  }}
                  disabled={ordersLoading}
                >
                  {ordersLoading ? "Refreshing…" : "Refresh"}
                </button>
              </div>
            </div>

            <div className="staff-filters" role="tablist" aria-label="Filter orders by status">
              <button
                type="button"
                role="tab"
                aria-selected={filter === "all"}
                className={"staff-filter" + (filter === "all" ? " is-active" : "")}
                onClick={() => setFilter("all")}
              >
                All <span>{counts.all}</span>
              </button>
              {ORDER_STATUSES.map((status) => (
                <button
                  key={status}
                  type="button"
                  role="tab"
                  aria-selected={filter === status}
                  className={`staff-filter is-${status}` + (filter === status ? " is-active" : "")}
                  onClick={() => setFilter(status)}
                >
                  {STATUS_LABEL[status]} <span>{counts[status]}</span>
                </button>
              ))}
            </div>

            {ordersError && (
              <div className="staff-inline-error" role="alert">
                {ordersError}
                <button type="button" onClick={() => void refreshOrders()}>
                  Retry
                </button>
              </div>
            )}
            {actionError && (
              <div className="staff-inline-error" role="alert">
                {actionError}
              </div>
            )}

            {ordersLoading && orders.length === 0 ? (
              <div className="staff-order-list" role="status" aria-live="polite">
                {[0, 1, 2].map((index) => (
                  <div className="staff-order staff-order-skeleton" key={index} aria-hidden="true">
                    <div className="staff-order-head">
                      <span className="skeleton sk-order-code" />
                      <span className="skeleton sk-order-badge" />
                    </div>
                    <span className="skeleton sk-order-line w-45" />
                    <span className="skeleton sk-order-line w-80" />
                    <span className="skeleton sk-order-line w-60" />
                    <div className="staff-order-foot">
                      <span className="skeleton sk-order-total" />
                      <span className="skeleton sk-order-btn" />
                    </div>
                  </div>
                ))}
                <span className="sr-only">Loading orders…</span>
              </div>
            ) : visibleOrders.length === 0 ? (
              <div className="staff-empty">
                <div className="staff-empty-mark" aria-hidden="true">
                  ✓
                </div>
                <h3>No orders</h3>
              </div>
            ) : (
              <div className="staff-order-list">
                {visibleOrders.map((order) => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    updatingId={updatingId}
                    onStatus={(orderId, status) => void changeStatus(orderId, status)}
                    onCancel={(target) => setCancelPopup({ stage: "confirm", order: target })}
                  />
                ))}
              </div>
            )}
          </section>

          {admin && (
            <aside className="staff-side">
              <section className="staff-panel staff-side-panel">
                <div className="staff-panel-head compact">
                  <div>
                    <p className="staff-eyebrow">Catalog</p>
                    <h2>Menu availability</h2>
                  </div>
                </div>

                {!overview && !overviewError && (
                  <div className="staff-menu-list" role="status" aria-live="polite">
                    {[0, 1, 2, 3].map((index) => (
                      <div className="staff-menu-row staff-menu-row-skeleton" key={index} aria-hidden="true">
                        <span className="skeleton sk-menu-photo" />
                        <div className="staff-menu-text">
                          <span className="skeleton sk-menu-name" />
                          <span className="skeleton sk-menu-sub" />
                        </div>
                      </div>
                    ))}
                    <span className="sr-only">Loading menu…</span>
                  </div>
                )}
                {overviewError && !overview && (
                  <div className="staff-inline-error" role="alert">
                    {overviewError}
                  </div>
                )}
                {overview && (
                  <div className="staff-menu-list">
                    {overview.menu.map((item) => (
                      <div
                        className={"staff-menu-row" + (item.available ? "" : " is-off")}
                        key={item.id}
                      >
                        <img src={item.image} alt="" />
                        <div className="staff-menu-text">
                          <strong>{item.name}</strong>
                          <span>
                            ${money(item.price)} · {item.available ? "Available" : "Sold out"}
                          </span>
                        </div>
                        <button
                          type="button"
                          className={"staff-toggle" + (item.available ? " is-on" : "")}
                          aria-pressed={item.available}
                          aria-label={
                            item.available
                              ? `Mark ${item.name} as sold out`
                              : `Make ${item.name} available`
                          }
                          disabled={menuBusy === item.id}
                          onClick={() => void toggleMenu(item.id, !item.available)}
                        >
                          <span />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {menuError && (
                  <div className="staff-inline-error" role="alert">
                    {menuError}
                  </div>
                )}
              </section>

                          </aside>
          )}
        </div>
      </main>

      {cancelPopup?.stage === "confirm" && (
        <div
          className="screen popup-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="staff-cancel-title"
        >
          <div className="popup-card is-confirm">
            <div className="popup-reveal">
              <h2 id="staff-cancel-title" className="popup-title">
                Cancel this order?
              </h2>
              <div className="confirm-actions">
                <button
                  type="button"
                  className="popup-btn secondary"
                  onClick={() => setCancelPopup(null)}
                >
                  Keep order
                </button>
                <button
                  type="button"
                  className="popup-btn danger"
                  onClick={() => void confirmCancel(cancelPopup.order)}
                >
                  Cancel order
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {cancelPopup && cancelPopup.stage !== "confirm" && (
        <FeedbackPopup phase={cancelPopup.stage as PopupPhase} labelledBy="staff-cancel-title">
          {cancelPopup.stage === "success" ? (
            <>
              <h2 id="staff-cancel-title" className="popup-title">
                Order cancelled
              </h2>
              <p className="popup-body">
                <strong className="popup-code">{cancelPopup.order.code}</strong>
              </p>
              <button type="button" className="popup-btn" onClick={() => setCancelPopup(null)}>
                Done
              </button>
            </>
          ) : (
            <>
              <h2 id="staff-cancel-title" className="popup-title">
                Could not cancel
              </h2>
              <p className="popup-body" role="alert">
                {cancelPopup.stage === "error"
                  ? cancelPopup.error
                  : "The order could not be cancelled. Please try again."}
              </p>
              <button type="button" className="popup-btn" onClick={() => setCancelPopup(null)}>
                Close
              </button>
            </>
          )}
        </FeedbackPopup>
      )}
    </div>
  );
}

export default function StaffPortal(props: Props) {
  if (props.user && props.user.role !== "customer") {
    return <StaffDashboard {...props} user={props.user} />;
  }
  return <StaffLogin {...props} />;
}
