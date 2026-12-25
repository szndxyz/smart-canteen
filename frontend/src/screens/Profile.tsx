import { useCallback, useEffect, useState } from "react";
import {
  ApiError,
  STATUS_LABEL,
  api,
  errorMessage,
  formatClock,
  formatDay,
  orderSummary,
  type Order,
  type User,
} from "../api";
import { money } from "../cart";
import { HoldToConfirmButton } from "../components/HoldToConfirmButton";

type Props = {
  user: User;
  onBack: () => void;
  onLogout: () => void;
  onSessionExpired: () => void;
};

// Figma "User profile" — frame 1:558.
// Log out is the supplied HoldToConfirmButton: hold 1.6 s to confirm.
// The sheet between the name and the logout button shows the customer's last
// five orders from GET /api/orders/list.php (real persisted receipts).
export default function Profile({ user, onBack, onLogout, onSessionExpired }: Props) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api.listOrders(5);
      setOrders(result.orders);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [onSessionExpired]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="screen gradient-screen profile-screen">
      <button type="button" className="bare-icon profile-back" onClick={onBack} aria-label="Back">
        <img src="/figma/profile-arrow.svg" alt="" />
      </button>

      <div className="profile-sheet" />

      <div className="avatar">
        <span className="avatar-fallback" aria-hidden="true">
          {user.username.slice(0, 1).toUpperCase()}
        </span>
        {user.avatar && (
          <img
            src={user.avatar}
            alt={`${user.username}'s school picture`}
            decoding="async"
            referrerPolicy="no-referrer"
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        )}
      </div>
      <h1 className="profile-name">{user.name}</h1>
      <p className="profile-handle">@{user.username}</p>

      <div className="profile-orders">
        <div className="profile-orders-head">
          <span>Recent orders</span>
          <button type="button" onClick={() => void load()} disabled={loading}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>

        {loading && orders.length === 0 && (
          <div className="po-skeleton" role="status" aria-live="polite">
            {[0, 1, 2].map((index) => (
              <div className="po-card po-card-skeleton" key={index} aria-hidden="true">
                <div className="po-top">
                  <span className="skeleton sk-po-code" />
                  <span className="skeleton sk-po-badge" />
                </div>
                <span className="skeleton sk-po-summary" />
                <div className="po-bottom">
                  <span className="skeleton sk-po-date" />
                  <span className="skeleton sk-po-total" />
                </div>
              </div>
            ))}
            <span className="sr-only">Fetching your orders…</span>
          </div>
        )}

        {!loading && error && (
          <div className="profile-state is-error" role="alert">
            <span>{error}</span>
            <button type="button" className="ghost-btn small" onClick={() => void load()}>
              Try again
            </button>
          </div>
        )}

        {!(loading && orders.length === 0) && !error && orders.length === 0 && (
          <div className="profile-state">
            <span>No orders yet.</span>
          </div>
        )}

        {orders.map((order) => (
          <article className={`po-card is-${order.status}`} key={order.id}>
            <div className="po-top">
              <span className="po-code">{order.code}</span>
              <span className={`status-badge is-${order.status}`}>{STATUS_LABEL[order.status]}</span>
            </div>
            <p className="po-summary">{orderSummary(order)}</p>
            <div className="po-bottom">
              <span>
                {formatDay(order.createdAt)} · {formatClock(order.createdAt)}
              </span>
              <strong>${money(order.total)}</strong>
            </div>
          </article>
        ))}
      </div>

      <HoldToConfirmButton className="logout-btn" onConfirm={() => onLogout()}>
        <span>Log out</span>
        <img src="/figma/signout.svg" alt="" />
      </HoldToConfirmButton>
    </section>
  );
}
