import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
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
  type EmployeeRequest,
  type EmployeeWorkspace,
  type OptionInput,
  type Order,
  type OrderStatus,
  type RequestStatus,
  type ShopRequest,
  type User,
} from "../api";
import { imgUrl } from "../assets";
import { money } from "../cart";
import { useOnline, useTimezoneRevision } from "../hooks";
import FeedbackPopup, { type PopupPhase } from "../components/FeedbackPopup";
import { HoldToConfirmButton } from "../components/HoldToConfirmButton";
import SalesGraph from "../components/SalesGraph";
import type { Theme } from "../components/ThemeToggle";
import { compressImageFile } from "../image";
import { SHOP_CATEGORY_OPTIONS } from "../shops";
import "./StaffPortal.css";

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




function StaffLogin({
  theme,
  onToggleTheme,
  onStaffLogin,
  onExit,
}: Omit<Props, "onLogout">) {
  const [role, setRole] = useState<StaffRole>("employee");
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const switchRole = (next: StaffRole) => {
    setRole(next);
    setError("");
    if (next === "admin") setMode("login");
  };

  const switchMode = (next: "login" | "register") => {
    setMode(next);
    setError("");
    setNotice("");
    setPassword("");
    setConfirm("");
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError("");
    setNotice("");

    if (mode === "register") {
      const name = fullName.trim();
      if (!username.trim() || name.length < 2) {
        setError("Enter a username and your full name.");
        return;
      }
      if (password.length < 8) {
        setError("Use a password with at least 8 characters.");
        return;
      }
      if (password !== confirm) {
        setError("The two passwords do not match.");
        return;
      }
      setBusy(true);
      try {
        await api.registerEmployee(username.trim(), name, password);
        setMode("login");
        setFullName("");
        setPassword("");
        setConfirm("");
        setNotice("Request sent to the admin. Sign in after the admin approves your account.");
      } catch (err) {
        setError(errorMessage(err));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!username.trim() || !password) {
      setError("Enter both your username and password.");
      return;
    }
    setBusy(true);
    try {
      await onStaffLogin(role, username.trim(), password);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const registering = mode === "register";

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
          <h1>{registering ? "Employee sign up" : "Staff sign in"}</h1>
          {registering && (
            <p className="staff-login-lede">
              Send an account request to the admin. You can sign in after the admin approves it.
            </p>
          )}

          {!registering && (
            <div className="staff-role-switch" role="tablist" aria-label="Staff role">
              <button
                type="button"
                role="tab"
                aria-selected={role === "employee"}
                className={role === "employee" ? "is-active" : ""}
                onClick={() => switchRole("employee")}
              >
                Employee
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={role === "admin"}
                className={role === "admin" ? "is-active" : ""}
                onClick={() => switchRole("admin")}
              >
                Admin
              </button>
            </div>
          )}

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
            {registering && (
              <label className="staff-field">
                <span>Full name</span>
                <input
                  name="staff-full-name"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  autoComplete="name"
                  maxLength={100}
                  placeholder="Your full name"
                />
              </label>
            )}
            <label className="staff-field">
              <span>Password</span>
              <input
                name="staff-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={registering ? "new-password" : "current-password"}
                maxLength={72}
                placeholder={registering ? "At least 8 characters" : "Password"}
              />
            </label>
            {registering && (
              <label className="staff-field">
                <span>Confirm password</span>
                <input
                  name="staff-password-confirm"
                  type="password"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  autoComplete="new-password"
                  maxLength={72}
                  placeholder="Repeat the password"
                />
              </label>
            )}

            {notice && (
              <p className="staff-note" role="status">
                {notice}
              </p>
            )}
            <p className="staff-form-error" role={error ? "alert" : undefined}>
              {error}
            </p>

            <button type="submit" className="staff-primary-btn" disabled={busy}>
              {busy
                ? registering
                  ? "Sending request…"
                  : "Signing in…"
                : registering
                  ? "Send request to admin"
                  : `Sign in as ${role === "employee" ? "employee" : "admin"}`}
            </button>
          </form>

          {registering ? (
            <p className="sp-auth-switch">
              Already approved?{" "}
              <button type="button" className="sp-link-btn" onClick={() => switchMode("login")}>
                Sign in
              </button>
            </p>
          ) : (
            role === "employee" && (
              <p className="sp-auth-switch">
                New employee?{" "}
                <button type="button" className="sp-link-btn" onClick={() => switchMode("register")}>
                  Request an account
                </button>
              </p>
            )
          )}
        </section>
      </main>
    </div>
  );
}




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




const STATUS_TEXT: Record<RequestStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
};

function StatusPill({ status }: { status: RequestStatus }) {
  return <span className={`sp-pill is-${status}`}>{STATUS_TEXT[status] ?? status}</span>;
}

type PriceRow = { name: string; price: string };

function OptionRows({
  title,
  addLabel,
  rows,
  onChange,
  disabled,
}: {
  title: string;
  addLabel: string;
  rows: PriceRow[];
  onChange: (rows: PriceRow[]) => void;
  disabled: boolean;
}) {
  const update = (index: number, patch: Partial<PriceRow>) => {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };
  return (
    <div className="sp-options">
      <span className="sp-options-title">{title}</span>
      {rows.map((row, index) => (
        <div className="sp-option-row" key={index}>
          <input
            value={row.name}
            placeholder="Name"
            maxLength={40}
            onChange={(event) => update(index, { name: event.target.value })}
            disabled={disabled}
            aria-label={`${title} name`}
          />
          <input
            value={row.price}
            placeholder="Price"
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            onChange={(event) => update(index, { price: event.target.value })}
            disabled={disabled}
            aria-label={`${title} price`}
          />
          <button
            type="button"
            className="sp-option-remove"
            onClick={() => onChange(rows.filter((_, i) => i !== index))}
            disabled={disabled}
            aria-label={`Remove ${title} row`}
          >
            ×
          </button>
        </div>
      ))}
      <button
        type="button"
        className="sp-option-add"
        onClick={() => onChange([...rows, { name: "", price: "" }])}
        disabled={disabled || rows.length >= 20}
      >
        {addLabel}
      </button>
    </div>
  );
}

function parseRows(rows: PriceRow[], label: string): { options: OptionInput[]; error: string } {
  const options: OptionInput[] = [];
  for (const row of rows) {
    const name = row.name.trim();
    if (!name) return { options: [], error: `${label} need a name.` };
    const price = row.price.trim() === "" ? 0 : Number(row.price);
    if (!Number.isFinite(price) || price < 0) {
      return { options: [], error: `${label} need a price of 0 or more.` };
    }
    options.push({ name, price });
  }
  return { options, error: "" };
}




function EmployeeWorkspacePanel({ onLogout }: { onLogout: () => Promise<void> }) {
  const [data, setData] = useState<EmployeeWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // New shop request form
  const [logo, setLogo] = useState("");
  const [shopName, setShopName] = useState("");
  const [category, setCategory] = useState(SHOP_CATEGORY_OPTIONS[0]);
  const [logoBusy, setLogoBusy] = useState(false);
  const [shopBusy, setShopBusy] = useState(false);
  const [shopError, setShopError] = useState("");
  const [note, setNote] = useState("");

  // Add food form (one shop at a time)
  const [openShopId, setOpenShopId] = useState<string | null>(null);
  const [foodImage, setFoodImage] = useState("");
  const [foodImageBusy, setFoodImageBusy] = useState(false);
  const [foodName, setFoodName] = useState("");
  const [foodPrice, setFoodPrice] = useState("");
  const [sides, setSides] = useState<PriceRow[]>([]);
  const [extras, setExtras] = useState<PriceRow[]>([]);
  const [foodBusy, setFoodBusy] = useState(false);
  const [foodError, setFoodError] = useState("");
  const [foodNote, setFoodNote] = useState("");

  const load = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError("");
      }
      try {
        const result = await api.employeeWorkspace();
        setData(result);
        setError("");
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          await onLogout();
          return;
        }
        setError(errorMessage(err));
      } finally {
        setLoading(false);
      }
    },
    [onLogout],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const readLogo = async (file: File | undefined) => {
    if (!file || logoBusy) return;
    setLogoBusy(true);
    setShopError("");
    setNote("");
    try {
      setLogo(await compressImageFile(file));
    } catch (err) {
      setShopError(errorMessage(err));
    } finally {
      setLogoBusy(false);
    }
  };

  const readFoodImage = async (file: File | undefined) => {
    if (!file || foodImageBusy) return;
    setFoodImageBusy(true);
    setFoodError("");
    try {
      setFoodImage(await compressImageFile(file));
    } catch (err) {
      setFoodError(errorMessage(err));
    } finally {
      setFoodImageBusy(false);
    }
  };

  const submitShop = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (shopBusy) return;
    setShopError("");
    setNote("");
    const name = shopName.trim();
    if (!logo) {
      setShopError("Upload a shop logo.");
      return;
    }
    if (name.length < 2) {
      setShopError("Enter a shop name of at least 2 characters.");
      return;
    }
    setShopBusy(true);
    try {
      const result = await api.requestShop({ name, category, image: logo });
      setData((prev) =>
        prev ? { ...prev, requests: [result.request, ...prev.requests] } : prev,
      );
      setShopName("");
      setLogo("");
      setNote("Shop request sent to the admin. It will show here as approved after review.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await onLogout();
        return;
      }
      setShopError(errorMessage(err));
    } finally {
      setShopBusy(false);
    }
  };

  const toggleFoodForm = (shopId: string) => {
    if (openShopId === shopId) {
      setOpenShopId(null);
      return;
    }
    setOpenShopId(shopId);
    setFoodImage("");
    setFoodName("");
    setFoodPrice("");
    setSides([]);
    setExtras([]);
    setFoodError("");
    setFoodNote("");
  };

  const submitFood = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const shopId = openShopId;
    if (!shopId || foodBusy) return;
    setFoodError("");
    setFoodNote("");
    const name = foodName.trim();
    if (!foodImage) {
      setFoodError("Upload a food photo.");
      return;
    }
    if (!name) {
      setFoodError("Enter the food name.");
      return;
    }
    const price = foodPrice.trim() === "" ? NaN : Number(foodPrice);
    if (!Number.isFinite(price) || price < 0) {
      setFoodError("Enter a price of 0 or more.");
      return;
    }
    const sideParsed = parseRows(sides, "Side options");
    if (sideParsed.error) {
      setFoodError(sideParsed.error);
      return;
    }
    const extraParsed = parseRows(extras, "Extras");
    if (extraParsed.error) {
      setFoodError(extraParsed.error);
      return;
    }
    setFoodBusy(true);
    try {
      const result = await api.createProduct({
        shopId,
        name,
        price,
        image: foodImage,
        sides: sideParsed.options,
        extras: extraParsed.options,
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              shops: prev.shops.map((shop) =>
                shop.id === shopId
                  ? { ...shop, products: [...shop.products, result.product] }
                  : shop,
              ),
            }
          : prev,
      );
      setOpenShopId(null);
      setFoodImage("");
      setFoodName("");
      setFoodPrice("");
      setSides([]);
      setExtras([]);
      setFoodNote(`“${name}” was added to your shop.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await onLogout();
        return;
      }
      setFoodError(errorMessage(err));
    } finally {
      setFoodBusy(false);
    }
  };

  return (
    <section className="staff-panel staff-shops-panel">
      <div className="staff-panel-head compact">
        <div>
          <p className="staff-eyebrow">Employee workspace</p>
          <h2>My shops</h2>
        </div>
        {data && (
          <button
            type="button"
            className="staff-secondary-btn"
            onClick={() => void load(true)}
            disabled={loading}
          >
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        )}
      </div>

      {error && (
        <div className="staff-inline-error" role="alert">
          {error}
          <button type="button" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}
      {!data && !error && (
        <p className="sp-muted" role="status">
          Loading your shops…
        </p>
      )}

      {data && (
        <div className="sp-workspace">
          <div className="sp-workspace-col">
            <h3 className="sp-subhead">Request a new shop</h3>
            <p className="sp-hint">
              Send your shop logo, name and category to the admin. After approval you can add food
              and upload photos.
            </p>
            <form className="sp-form" onSubmit={submitShop} noValidate>
              <div className="sp-upload-row">
                <label className="sp-upload">
                  {logo ? (
                    <img src={logo} alt="Shop logo preview" />
                  ) : (
                    <span className="sp-upload-empty" aria-hidden="true">
                      +
                    </span>
                  )}
                  <span className="sp-upload-text">
                    {logoBusy ? "Preparing…" : logo ? "Change logo" : "Upload logo"}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) => {
                      void readLogo(event.target.files?.[0]);
                      event.currentTarget.value = "";
                    }}
                    disabled={logoBusy || shopBusy}
                    aria-label="Shop logo"
                  />
                </label>
                <label className="staff-field sp-grow">
                  <span>Shop name</span>
                  <input
                    value={shopName}
                    onChange={(event) => setShopName(event.target.value)}
                    maxLength={60}
                    placeholder="e.g. Green Bowl"
                    disabled={shopBusy}
                  />
                </label>
              </div>
              <label className="staff-field">
                <span>Category</span>
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  disabled={shopBusy}
                >
                  {SHOP_CATEGORY_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </label>
              <p className="staff-form-error" role={shopError ? "alert" : undefined}>
                {shopError}
              </p>
              <button
                type="submit"
                className="staff-primary-btn sp-submit"
                disabled={shopBusy || logoBusy}
              >
                {shopBusy ? "Sending…" : "Send shop request"}
              </button>
            </form>

            {data.requests.length > 0 && (
              <div className="sp-requests">
                <h3 className="sp-subhead">Your requests</h3>
                {data.requests.map((request) => (
                  <article className="sp-request" key={request.id}>
                    <span className="sp-request-logo">
                      <img src={imgUrl(request.image)} alt="" loading="lazy" decoding="async" />
                    </span>
                    <div className="sp-request-text">
                      <strong>{request.name}</strong>
                      <span>
                        {request.category} · {formatDay(request.createdAt)}
                      </span>
                    </div>
                    <StatusPill status={request.status} />
                  </article>
                ))}
              </div>
            )}
          </div>

          <div className="sp-workspace-col">
            <h3 className="sp-subhead">Approved shops</h3>
            {note && (
              <p className="staff-note sp-note" role="status">
                {note}
              </p>
            )}
            {foodNote && (
              <p className="staff-note sp-note" role="status">
                {foodNote}
              </p>
            )}
            {data.shops.length === 0 ? (
              <p className="sp-muted">
                No approved shops yet. Send a shop request to the admin.
              </p>
            ) : (
              data.shops.map((shop) => (
                <article className="sp-shop" key={shop.id}>
                  <header className="sp-shop-head">
                    <span className="sp-request-logo">
                      <img src={imgUrl(shop.image)} alt="" loading="lazy" decoding="async" />
                    </span>
                    <div className="sp-request-text">
                      <strong>{shop.name}</strong>
                      <span>
                        {shop.category || "Shop"} · {shop.available ? "Open" : "Sold out"}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="sp-mini-btn is-approve"
                      onClick={() => toggleFoodForm(shop.id)}
                    >
                      {openShopId === shop.id ? "Close" : "Add food"}
                    </button>
                  </header>

                  {shop.products.length > 0 ? (
                    <div className="sp-products">
                      {shop.products.map((product) => (
                        <div className="sp-product" key={product.id}>
                          <span className="sp-product-photo">
                            <img src={imgUrl(product.image)} alt="" loading="lazy" decoding="async" />
                          </span>
                          <div className="sp-product-text">
                            <strong>{product.name}</strong>
                            <span>
                              ${money(product.price)} · {product.available ? "Available" : "Sold out"}
                            </span>
                            <span>
                              {product.options.length > 0
                                ? product.options
                                    .map(
                                      (option) =>
                                        `${option.kind === "side" ? "Side" : "Extra"}: ${option.name} ($${money(option.price)})`,
                                    )
                                    .join(" · ")
                                : "No side options or extras"}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="sp-muted sp-shop-empty">No food yet. Add your first item.</p>
                  )}

                  {openShopId === shop.id && (
                    <form className="sp-form sp-food-form" onSubmit={submitFood} noValidate>
                      <h3 className="sp-subhead">Add food to {shop.name}</h3>
                      <div className="sp-upload-row">
                        <label className="sp-upload">
                          {foodImage ? (
                            <img src={foodImage} alt="Food preview" />
                          ) : (
                            <span className="sp-upload-empty" aria-hidden="true">
                              +
                            </span>
                          )}
                          <span className="sp-upload-text">
                            {foodImageBusy
                              ? "Preparing…"
                              : foodImage
                                ? "Change photo"
                                : "Upload photo"}
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={(event) => {
                              void readFoodImage(event.target.files?.[0]);
                              event.currentTarget.value = "";
                            }}
                            disabled={foodImageBusy || foodBusy}
                            aria-label="Food photo"
                          />
                        </label>
                        <label className="staff-field sp-grow">
                          <span>Food name</span>
                          <input
                            value={foodName}
                            onChange={(event) => setFoodName(event.target.value)}
                            maxLength={80}
                            placeholder="e.g. Chicken Bowl"
                            disabled={foodBusy}
                          />
                        </label>
                        <label className="staff-field sp-price-field">
                          <span>Price ($)</span>
                          <input
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.01"
                            value={foodPrice}
                            onChange={(event) => setFoodPrice(event.target.value)}
                            placeholder="0.00"
                            disabled={foodBusy}
                          />
                        </label>
                      </div>

                      <div className="sp-options-grid">
                        <OptionRows
                          title="Side options"
                          addLabel="+ Add side option"
                          rows={sides}
                          onChange={setSides}
                          disabled={foodBusy || foodImageBusy}
                        />
                        <OptionRows
                          title="Extras"
                          addLabel="+ Add extra"
                          rows={extras}
                          onChange={setExtras}
                          disabled={foodBusy || foodImageBusy}
                        />
                      </div>

                      <p className="staff-form-error" role={foodError ? "alert" : undefined}>
                        {foodError}
                      </p>
                      <button
                        type="submit"
                        className="staff-primary-btn sp-submit"
                        disabled={foodBusy || foodImageBusy}
                      >
                        {foodBusy ? "Adding…" : "Add food"}
                      </button>
                    </form>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}




function StaffDashboard({
  user,
  theme,
  onToggleTheme,
  onLogout,
  onExit,
}: Omit<Props, "onStaffLogin"> & { user: User }) {
  const admin = user.role === "admin";

  const online = useOnline();
  const tzRevision = useTimezoneRevision();
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(!admin);
  const [ordersLoadingMore, setOrdersLoadingMore] = useState(false);
  const [ordersHasMore, setOrdersHasMore] = useState(false);
  const [ordersError, setOrdersError] = useState("");
  const [actionError, setActionError] = useState("");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [overviewError, setOverviewError] = useState("");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [filter, setFilter] = useState<OrderStatus | "all">("all");
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [menuBusy, setMenuBusy] = useState<string | null>(null);
  const [menuError, setMenuError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [requestBusy, setRequestBusy] = useState<string | null>(null);
  const [requestError, setRequestError] = useState("");
  const [cancelPopup, setCancelPopup] = useState<CancelPopup | null>(null);

  const refreshOrders = useCallback(
    async (silent = false) => {
      // Admins do not have the order queue any more.
      if (admin) return;
      if (!silent) setOrdersLoading(true);
      try {
        const result = await api.listOrders(20);
        setOrders(result.orders);
        setOrdersHasMore(result.orders.length === 20);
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
    [admin, onLogout],
  );

  const loadMoreOrders = useCallback(async () => {
    if (admin || ordersLoadingMore || !ordersHasMore) return;
    setOrdersLoadingMore(true);
    try {
      const result = await api.listOrders(20, undefined, orders.length);
      setOrders((prev) => {
        const seen = new Set(prev.map((order) => order.id));
        return [...prev, ...result.orders.filter((order) => !seen.has(order.id))];
      });
      setOrdersHasMore(result.orders.length === 20);
    } catch (err) {
      setOrdersError(errorMessage(err));
    } finally {
      setOrdersLoadingMore(false);
    }
  }, [admin, orders.length, ordersHasMore, ordersLoadingMore]);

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

  // Poll the queue / overview every 8 s while visible and online.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine !== false) {
        void refreshOrders(true);
        void refreshOverview(true);
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [refreshOrders, refreshOverview]);

  const wasOnline = useRef(navigator.onLine !== false);
  useEffect(() => {
    if (online && !wasOnline.current) {
      void refreshOrders(true);
      void refreshOverview(true);
    }
    wasOnline.current = online;
  }, [online, refreshOrders, refreshOverview]);

  const changeStatus = async (orderId: number, status: OrderStatus) => {
    if (updatingId !== null) return;
    setUpdatingId(orderId);
    setActionError("");
    try {
      const result = await api.updateOrderStatus(orderId, status);
      setOrders((prev) => prev.map((order) => (order.id === orderId ? result.order : order)));
      setLastUpdated(new Date());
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

  // Cancel goes through an in-app popup: confirm -> spinner -> tick or X -> text.
  const confirmCancel = async (order: Order) => {
    if (updatingId !== null) return;
    setCancelPopup({ stage: "loading", order });
    setActionError("");
    try {
      const result = await api.updateOrderStatus(order.id, "cancelled");
      setOrders((prev) => prev.map((item) => (item.id === order.id ? result.order : item)));
      setLastUpdated(new Date());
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

  const removeShop = async (itemId: string) => {
    if (menuBusy !== null) return;
    setMenuBusy(itemId);
    setMenuError("");
    try {
      await api.deleteShop(itemId);
      setOverview((prev) =>
        prev ? { ...prev, menu: prev.menu.filter((item) => item.id !== itemId) } : prev,
      );
      setDeleteTarget(null);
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

  const reviewRequest = async (
    type: "employee" | "shop",
    id: number,
    action: "approve" | "reject",
  ) => {
    if (requestBusy !== null) return;
    const key = `${type}-${id}`;
    setRequestBusy(key);
    setRequestError("");
    try {
      const result = await api.reviewRequest(type, id, action);
      setOverview((prev) => {
        if (!prev) return prev;
        if (type === "employee") {
          const updated = result.request as EmployeeRequest;
          return {
            ...prev,
            employeeRequests: prev.employeeRequests.map((request) =>
              request.id === id ? updated : request,
            ),
          };
        }
        const updated = result.request as ShopRequest;
        return {
          ...prev,
          shopRequests: prev.shopRequests.map((request) =>
            request.id === id ? updated : request,
          ),
        };
      });
      // Approval creates the employee account / shop row, so reload the overview.
      if (action === "approve") void refreshOverview(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await onLogout();
        return;
      }
      setRequestError(errorMessage(err));
      void refreshOverview(true);
    } finally {
      setRequestBusy(null);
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

  const pendingEmployeeRequests = useMemo(
    () => (overview?.employeeRequests ?? []).filter((request) => request.status === "pending"),
    [overview],
  );
  const pendingShopRequests = useMemo(
    () => (overview?.shopRequests ?? []).filter((request) => request.status === "pending"),
    [overview],
  );
  const pendingApprovals = pendingEmployeeRequests.length + pendingShopRequests.length;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const firstName = user.name.split(/\s+/)[0] || user.name;
  const todayLabel = new Date().toLocaleDateString([], {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const ordersPanel = (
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
            onClick={() => void refreshOrders()}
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
          {ordersHasMore && (
            <button
              type="button"
              className="staff-secondary-btn staff-load-more"
              onClick={() => void loadMoreOrders()}
              disabled={ordersLoadingMore}
            >
              {ordersLoadingMore ? "Loading…" : "Load more orders"}
            </button>
          )}
        </div>
      )}
    </section>
  );

  return (
    <div className="staff-root" data-tz={tzRevision}>
      {!online && <div className="offline-bar" role="status">You are offline</div>}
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
                  <span className="staff-stat-label">Live queue</span>
                  <strong>{overview.stats.activeOrders}</strong>
                </div>
                <div className="staff-stat">
                  <span className="staff-stat-label">Pending approvals</span>
                  <strong>{pendingApprovals}</strong>
                </div>
                <div className="staff-stat">
                  <span className="staff-stat-label">Customer accounts</span>
                  <strong>{overview.users.counts.customers}</strong>
                </div>
              </div>
            )}

            {overview && (
              <section className="staff-panel staff-sales-panel">
                <div className="staff-panel-head compact">
                  <div>
                    <p className="staff-eyebrow">Analytics</p>
                    <h2>Sales</h2>
                  </div>
                </div>
                <SalesGraph series={overview.series} />
              </section>
            )}

            <div className="staff-columns">
              <section className="staff-panel staff-requests-panel">
                <div className="staff-panel-head compact">
                  <div>
                    <p className="staff-eyebrow">Approvals</p>
                    <h2>Pending requests</h2>
                  </div>
                </div>

                {requestError && (
                  <div className="staff-inline-error" role="alert">
                    {requestError}
                  </div>
                )}
                {overviewError && overview && (
                  <div className="staff-inline-error" role="alert">
                    {overviewError}
                    <button type="button" onClick={() => void refreshOverview()}>
                      Retry
                    </button>
                  </div>
                )}
                {!overview && !overviewError && (
                  <p className="sp-muted" role="status">
                    Loading requests…
                  </p>
                )}
                {overview && pendingApprovals === 0 && (
                  <div className="staff-empty small">
                    <div className="staff-empty-mark" aria-hidden="true">
                      ✓
                    </div>
                    <h3>No pending requests</h3>
                    <p>New employee and shop requests will show here.</p>
                  </div>
                )}
                {overview && pendingApprovals > 0 && (
                  <div className="sp-request-list">
                    {pendingEmployeeRequests.map((request) => {
                      const key = `employee-${request.id}`;
                      const busy = requestBusy === key;
                      return (
                        <article className="sp-request" key={key}>
                          <span className="sp-request-logo is-initial" aria-hidden="true">
                            {initials(request.name)}
                          </span>
                          <div className="sp-request-text">
                            <strong>{request.name}</strong>
                            <span>Employee account · @{request.username}</span>
                            <span className="sp-request-meta">
                              Requested {formatDay(request.createdAt)}
                            </span>
                          </div>
                          <div className="sp-request-actions">
                            <button
                              type="button"
                              className="sp-mini-btn is-approve"
                              onClick={() => void reviewRequest("employee", request.id, "approve")}
                              disabled={requestBusy !== null}
                            >
                              {busy ? "Saving…" : "Approve"}
                            </button>
                            <button
                              type="button"
                              className="sp-mini-btn is-reject"
                              onClick={() => void reviewRequest("employee", request.id, "reject")}
                              disabled={requestBusy !== null}
                            >
                              Reject
                            </button>
                          </div>
                        </article>
                      );
                    })}
                    {pendingShopRequests.map((request) => {
                      const key = `shop-${request.id}`;
                      const busy = requestBusy === key;
                      return (
                        <article className="sp-request" key={key}>
                          <span className="sp-request-logo">
                            <img src={request.image} alt="" />
                          </span>
                          <div className="sp-request-text">
                            <strong>{request.name}</strong>
                            <span>
                              New shop · {request.category} · by {request.employeeName || "employee"}
                            </span>
                            <span className="sp-request-meta">
                              Requested {formatDay(request.createdAt)}
                            </span>
                          </div>
                          <div className="sp-request-actions">
                            <button
                              type="button"
                              className="sp-mini-btn is-approve"
                              onClick={() => void reviewRequest("shop", request.id, "approve")}
                              disabled={requestBusy !== null}
                            >
                              {busy ? "Saving…" : "Approve"}
                            </button>
                            <button
                              type="button"
                              className="sp-mini-btn is-reject"
                              onClick={() => void reviewRequest("shop", request.id, "reject")}
                              disabled={requestBusy !== null}
                            >
                              Reject
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>

              <aside className="staff-side">
                <section className="staff-panel staff-side-panel">
                  <div className="staff-panel-head compact">
                    <div>
                      <p className="staff-eyebrow">Shops</p>
                      <h2>Shop availability</h2>
                    </div>
                  </div>

                  {!overview && !overviewError && (
                    <div className="staff-menu-list" role="status" aria-live="polite">
                      {[0, 1, 2, 3].map((index) => (
                        <div
                          className="staff-menu-row staff-menu-row-skeleton"
                          key={index}
                          aria-hidden="true"
                        >
                          <span className="skeleton sk-menu-photo" />
                          <div className="staff-menu-text">
                            <span className="skeleton sk-menu-name" />
                            <span className="skeleton sk-menu-sub" />
                          </div>
                        </div>
                      ))}
                      <span className="sr-only">Loading shops…</span>
                    </div>
                  )}
                  {overviewError && !overview && (
                    <div className="staff-inline-error" role="alert">
                      {overviewError}
                    </div>
                  )}
                  {overview && (
                    <div className="staff-menu-list">
                      {overview.menu.length === 0 && (
                        <p className="sp-muted">No shops yet.</p>
                      )}
                      {overview.menu.map((item) => (
                        <div
                          className={"staff-menu-row" + (item.available ? "" : " is-off")}
                          key={item.id}
                        >
                          <img src={imgUrl(item.image)} alt="" loading="lazy" decoding="async" />
                          <div className="staff-menu-text">
                            <strong>{item.name}</strong>
                            <span>
                              {item.category ? `${item.category} · ` : ""}$
                              {money(item.price)} · {item.available ? "Available" : "Sold out"}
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
                            disabled={menuBusy !== null}
                            onClick={() => void toggleMenu(item.id, !item.available)}
                          >
                            <span />
                          </button>
                          <div className="sp-menu-actions">
                            {deleteTarget === item.id ? (
                              <>
                                <button
                                  type="button"
                                  className="sp-mini-btn is-danger"
                                  onClick={() => void removeShop(item.id)}
                                  disabled={menuBusy !== null}
                                >
                                  {menuBusy === item.id ? "…" : "Delete"}
                                </button>
                                <button
                                  type="button"
                                  className="sp-mini-btn"
                                  onClick={() => setDeleteTarget(null)}
                                  disabled={menuBusy !== null}
                                >
                                  Keep
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="sp-mini-btn is-ghost-danger"
                                onClick={() => setDeleteTarget(item.id)}
                                disabled={menuBusy !== null}
                                aria-label={`Delete ${item.name}`}
                              >
                                Delete
                              </button>
                            )}
                          </div>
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
            </div>
          </>
        )}

        {!admin && (
          <>
            {ordersPanel}
            <EmployeeWorkspacePanel onLogout={onLogout} />
          </>
        )}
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
