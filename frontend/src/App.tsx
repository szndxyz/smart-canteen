import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ApiError,
  api,
  errorMessage,
  type Catalog,
  type Order,
  type User,
} from "./api";
import ThemeToggle, { type Theme } from "./components/ThemeToggle";
import {
  EMPTY_BOOK,
  buildPriceBook,
  cartCount,
  cartTotal,
  lineKey,
  normalizeCart,
  type CartLine,
} from "./cart";
import { ADDON_VISUALS } from "./data";
import Home from "./screens/Home";
import Login from "./screens/Login";
import Payment from "./screens/Payment";
import Popup from "./screens/Popup";
import Product, { type DisplayAddon } from "./screens/Product";
import Profile from "./screens/Profile";
import Search from "./screens/Search";
import StaffPortal from "./screens/StaffPortal";

type CustomerScreen = "login" | "home" | "search" | "product" | "payment" | "popup" | "profile";
type CatalogState = "idle" | "loading" | "ready" | "error";

const KEY_CART = "sc2_cart";
const KEY_THEME = "sc2_theme";

// The Figma frame is 430x932. It is uniformly scaled to fit inside the viewport
// (contain-fit) and centered there, so every element keeps its exact position
// relative to the others and nothing is ever clipped or stretched apart. The
// page background is full-bleed behind the frame.
const DESIGN_W = 430;
const DESIGN_H = 932;

function readStore<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function displayAddons(catalog: Catalog, kind: "topping" | "side"): DisplayAddon[] {
  return catalog.addons.flatMap((addon) => {
    if (addon.kind !== kind || !addon.available) return [];
    const visual = ADDON_VISUALS[addon.id];
    if (!visual) return [];
    return [{ id: addon.id, name: addon.name, price: addon.price, visual }];
  });
}

function useStageFit() {
  const stageRef = useRef<HTMLDivElement>(null);
  const [u, setU] = useState(1);
  const [landscape, setLandscape] = useState(false);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const apply = () => {
      // clientWidth/clientHeight include the stage's safe-area padding; the frame
      // fits inside the content box only.
      const cs = getComputedStyle(el);
      const pl = parseFloat(cs.paddingLeft) || 0;
      const pr = parseFloat(cs.paddingRight) || 0;
      const pt = parseFloat(cs.paddingTop) || 0;
      const pb = parseFloat(cs.paddingBottom) || 0;
      const vw = (el.clientWidth || window.innerWidth) - pl - pr;
      const vh = (el.clientHeight || window.innerHeight) - pt - pb;
      if (vw <= 0 || vh <= 0) return;
      // Landscape on any device (phones, tablets, PCs): rotate the portrait
      // frame so it fills the viewport instead of shrinking to a tiny strip.
      const isLandscape = vw > vh;
      setLandscape(isLandscape);
      if (isLandscape) {
        setU(Math.min(vw / DESIGN_H, vh / DESIGN_W));
      } else {
        setU(Math.min(vw / DESIGN_W, vh / DESIGN_H));
      }
    };

    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    window.addEventListener("orientationchange", apply);
    window.visualViewport?.addEventListener("resize", apply);
    return () => {
      ro.disconnect();
      window.removeEventListener("orientationchange", apply);
      window.visualViewport?.removeEventListener("resize", apply);
    };
  }, []);

  return { stageRef, u, landscape };
}

export default function App() {
  const { stageRef, u, landscape } = useStageFit();

  // ---------- theme ----------
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return localStorage.getItem(KEY_THEME) === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(KEY_THEME, theme);
    } catch {
      /* ignore */
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#0f130f" : "#ffffff");
    const statusBar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (statusBar) statusBar.setAttribute("content", theme === "dark" ? "black" : "default");
    // Safari keeps the original page colour unless the root colour-scheme and
    // background are updated explicitly when the theme changes.
    document.documentElement.style.colorScheme = theme;
    document.documentElement.style.backgroundColor = theme === "dark" ? "#0f130f" : "#ffffff";
    if (document.body) document.body.style.backgroundColor = theme === "dark" ? "#0f130f" : "#ffffff";
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === "dark" ? "light" : "dark"));
  }, []);

  // ---------- customer-app / staff-portal route (#staff) ----------
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onHash = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // ---------- auth + data ----------
  const [user, setUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [bootError, setBootError] = useState("");
  const [bootNonce, setBootNonce] = useState(0);

  const [screen, setScreen] = useState<CustomerScreen>("login");
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogState, setCatalogState] = useState<CatalogState>("idle");
  const [catalogError, setCatalogError] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [productId, setProductId] = useState("burger");
  const [draftQty, setDraftQty] = useState(1);
  const [draftAddons, setDraftAddons] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [lastOrder, setLastOrder] = useState<Order | null>(null);
  const [loginNotice, setLoginNotice] = useState("");

  // Restore the PHP session (and SPA route) on first load / Retry.
  useEffect(() => {
    let cancelled = false;
    setAuthChecked(false);
    setBootError("");

    (async () => {
      try {
        const result = await api.me();
        if (cancelled) return;
        const nextUser = result.user;
        setUser(nextUser);

        if (nextUser?.role === "customer") {
          setCart(readStore<CartLine[]>(KEY_CART, []));
          setCatalog(null);
          setCatalogState("idle");
          setScreen("home");
        } else {
          setScreen("login");
          if (nextUser) window.location.hash = "#staff";
        }
        setAuthChecked(true);
      } catch (err) {
        if (cancelled) return;
        setBootError(errorMessage(err));
        setAuthChecked(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [bootNonce]);

  // Persist the cart while a customer is signed in.
  useEffect(() => {
    if (user?.role !== "customer") return;
    try {
      localStorage.setItem(KEY_CART, JSON.stringify(cart));
    } catch {
      /* storage full or blocked — cart still lives in memory */
    }
  }, [cart, user]);

  // ---------- catalog ----------
  const loadCatalog = useCallback(async () => {
    setCatalogState("loading");
    setCatalogError("");
    try {
      const nextCatalog = await api.catalog();
      setCatalog(nextCatalog);
      setCatalogState("ready");
      setCart((prev) => normalizeCart(prev, nextCatalog));
    } catch (err) {
      setCatalogError(errorMessage(err));
      setCatalogState("error");
    }
  }, []);

  useEffect(() => {
    if (user?.role === "customer" && screen !== "login" && catalogState === "idle") {
      void loadCatalog();
    }
  }, [user, screen, catalogState, loadCatalog]);

  const book = useMemo(() => (catalog ? buildPriceBook(catalog) : EMPTY_BOOK), [catalog]);
  const toppings = useMemo(
    () => (catalog ? displayAddons(catalog, "topping") : []),
    [catalog],
  );
  const sides = useMemo(() => (catalog ? displayAddons(catalog, "side") : []), [catalog]);

  const activeItem = useMemo(
    () => catalog?.items.find((item) => item.id === productId) ?? null,
    [catalog, productId],
  );

  useEffect(() => {
    if (screen === "product" && catalog && !activeItem) {
      setScreen("home");
    }
  }, [screen, catalog, activeItem]);

  // ---------- toast ----------
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const showToast = useCallback((text: string) => {
    setToast({ id: Date.now(), text });
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => {
      setToast(null);
      toastTimer.current = null;
    }, 2200);
  }, []);
  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  // ---------- auth actions ----------
  const clearStoredCart = () => {
    try {
      localStorage.removeItem(KEY_CART);
    } catch {
      /* ignore */
    }
  };

  const enterCustomerApp = useCallback((nextUser: User) => {
    setUser(nextUser);
    setLoginNotice("");
    setOrderError("");
    setLastOrder(null);
    setSubmitting(false);
    setDraftQty(1);
    setDraftAddons([]);
    setCatalog(null);
    setCatalogState("idle");
    setCatalogError("");
    setCart([]);
    clearStoredCart();
    setScreen("home");
  }, []);

  const handleLogin = useCallback(
    async (username: string, password: string) => {
      const result = await api.login("customer", username, password);
      enterCustomerApp(result.user);
    },
    [enterCustomerApp],
  );

  const handleRegister = useCallback(
    async (username: string, password: string) => {
      const result = await api.register(username, password);
      enterCustomerApp(result.user);
    },
    [enterCustomerApp],
  );

  const handleStaffLogin = useCallback(
    async (role: "employee" | "admin", username: string, password: string) => {
      const result = await api.login(role, username, password);
      setUser(result.user);
      setLoginNotice("");
      setOrderError("");
      setLastOrder(null);
      setSubmitting(false);
      setCatalog(null);
      setCatalogState("idle");
      setCatalogError("");
      setCart([]);
      clearStoredCart();
      setScreen("login");
    },
    [],
  );

  const handleLogout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      /* session may already be gone; clear the client state regardless */
    }
    clearStoredCart();
    setUser(null);
    setCart([]);
    setCatalog(null);
    setCatalogState("idle");
    setCatalogError("");
    setScreen("login");
    setLastOrder(null);
    setOrderError("");
    setSubmitting(false);
    setLoginNotice("");
  }, []);

  const handleSessionExpired = useCallback(() => {
    clearStoredCart();
    setUser(null);
    setCart([]);
    setCatalog(null);
    setCatalogState("idle");
    setCatalogError("");
    setScreen("login");
    setLastOrder(null);
    setOrderError("");
    setSubmitting(false);
    setLoginNotice("Your session expired. Please sign in again.");
  }, []);

  const exitStaffPortal = useCallback(() => {
    if (user && user.role !== "customer") {
      void handleLogout();
    }
    window.location.hash = "";
  }, [user, handleLogout]);

  // ---------- cart + navigation ----------
  const openProduct = useCallback(
    (id: string) => {
      const item = catalog?.items.find((candidate) => candidate.id === id);
      if (!item || !item.available) return;
      setProductId(id);
      setDraftQty(1);
      setDraftAddons([]);
      setOrderError("");
      setScreen("product");
    },
    [catalog],
  );

  const toggleAddon = useCallback((id: string) => {
    setDraftAddons((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const addToCart = useCallback(() => {
    if (!activeItem) return;
    const cleanAddons: string[] = [];
    for (const id of draftAddons) {
      if (book.addons[id]?.available && !cleanAddons.includes(id)) cleanAddons.push(id);
    }
    const key = lineKey(activeItem.id, cleanAddons);
    setCart((prev) => {
      const existing = prev.find((line) => line.key === key);
      if (existing) {
        return prev.map((line) =>
          line.key === key ? { ...line, qty: Math.min(99, line.qty + draftQty) } : line,
        );
      }
      return [...prev, { key, itemId: activeItem.id, qty: draftQty, addons: cleanAddons }];
    });
    // Stay on the product screen: the cart is one tap away on Home (FAB).
    showToast(`${activeItem.name} added to cart`);
  }, [activeItem, draftAddons, draftQty, book, showToast]);

  const removeLine = useCallback((key: string) => {
    setCart((prev) => prev.filter((line) => line.key !== key));
  }, []);

  const setLineQty = useCallback((key: string, qty: number) => {
    setCart((prev) =>
      qty <= 0
        ? prev.filter((line) => line.key !== key)
        : prev.map((line) => (line.key === key ? { ...line, qty: Math.min(99, qty) } : line)),
    );
  }, []);

  const submitOrder = useCallback(async () => {
    if (submitting || cart.length === 0) return;
    setSubmitting(true);
    setOrderError("");
    try {
      const draft = cart.map((line) => ({
        itemId: line.itemId,
        qty: line.qty,
        addons: line.addons,
      }));
      const result = await api.createOrder(draft);
      setLastOrder(result.order);
      setScreen("popup");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleSessionExpired();
        return;
      }
      setOrderError(errorMessage(err));

      // A sold-out / unavailable line was rejected by the server: refresh the
      // catalog and reconcile the cart so the customer can retry cleanly.
      if (err instanceof ApiError && (err.status === 409 || err.status === 422)) {
        try {
          const nextCatalog = await api.catalog();
          setCatalog(nextCatalog);
          setCatalogState("ready");
          setCart((prev) => normalizeCart(prev, nextCatalog));
        } catch {
          /* keep the original checkout error visible */
        }
      }
    } finally {
      setSubmitting(false);
    }
  }, [cart, submitting, handleSessionExpired]);

  const goBackHome = useCallback(() => {
    setCart([]);
    setLastOrder(null);
    setOrderError("");
    setScreen("home");
  }, []);

  const total = cartTotal(cart, book);
  const count = cartCount(cart);

  const isStaffView =
    hash.replace(/^#\/?/, "").toLowerCase().startsWith("staff") ||
    (user !== null && user.role !== "customer");

  // ---------- boot / connection error screen ----------
  if (!authChecked || bootError) {
    return (
      <div ref={stageRef} className={"stage tone-green" + (landscape ? " is-landscape" : "")} style={{ "--u": u } as CSSProperties}>
        <div className="col">
          <div className="screen gradient-screen boot-screen">
            <div className="boot-card" role={bootError ? "alert" : "status"}>
              {bootError ? (
                <>
                  <span className="home-state-icon" aria-hidden="true">
                    !
                  </span>
                  <h1>Can’t reach the canteen</h1>
                  <p>{bootError}</p>
                  <button
                    type="button"
                    className="ghost-btn on-green"
                    onClick={() => {
                      setBootError("");
                      setAuthChecked(false);
                      setBootNonce((n) => n + 1);
                    }}
                  >
                    Try again
                  </button>
                </>
              ) : (
                <>
                  <span className="spinner light" aria-hidden="true" />
                  <h1>Smart Canteen</h1>
                  <p>Opening the canteen…</p>
                </>
              )}
            </div>
          </div>
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
        </div>
      </div>
    );
  }

  // ---------- staff portal (employee / admin) ----------
  if (isStaffView) {
    return (
      <StaffPortal
        user={user}
        theme={theme}
        onToggleTheme={toggleTheme}
        onStaffLogin={handleStaffLogin}
        onLogout={handleLogout}
        onExit={exitStaffPortal}
      />
    );
  }

  // ---------- customer app (szndxyz Figma frame) ----------
  const tone = screen === "login" || screen === "profile" ? "green" : "white";

  return (
    <div ref={stageRef} className={`stage tone-${tone}` + (landscape ? " is-landscape" : "")} style={{ "--u": u } as CSSProperties}>
      <div className="col">
        {screen === "login" && (
          <Login
            notice={loginNotice}
            onLogin={handleLogin}
            onRegister={handleRegister}
          />
        )}

        {screen === "home" && user?.role === "customer" && (
          <Home
            user={user}
            cartCount={count}
            items={catalog?.items ?? []}
            state={catalogState}
            error={catalogError}
            onRetry={() => void loadCatalog()}
            onOpenSearch={() => setScreen("search")}
            onOpenProfile={() => setScreen("profile")}
            onOpenProduct={openProduct}
            onOpenCart={() => {
              setOrderError("");
              setScreen("payment");
            }}
          />
        )}

        {screen === "search" && user?.role === "customer" && (
          <Search items={catalog?.items ?? []} onBack={() => setScreen("home")} onOpenProduct={openProduct} />
        )}

        {screen === "product" && user?.role === "customer" && activeItem && (
          <Product
            item={activeItem}
            toppings={toppings}
            sides={sides}
            qty={draftQty}
            addons={draftAddons}
            onBack={() => setScreen("home")}
            onQty={setDraftQty}
            onToggleAddon={toggleAddon}
            onAddToCart={addToCart}
          />
        )}

        {(screen === "payment" || screen === "popup") && user?.role === "customer" && (
          <Payment
            cart={cart}
            book={book}
            total={total}
            count={count}
            submitting={submitting}
            error={orderError}
            onBack={() => {
              setOrderError("");
              setScreen("home");
            }}
            onRemove={removeLine}
            onQty={setLineQty}
            onSubmit={() => void submitOrder()}
          />
        )}

        {screen === "popup" && lastOrder && <Popup order={lastOrder} onGoBack={goBackHome} />}

        {screen === "profile" && user?.role === "customer" && (
          <Profile
            user={user}
            onBack={() => setScreen("home")}
            onLogout={() => void handleLogout()}
            onSessionExpired={handleSessionExpired}
          />
        )}

        {toast && (
          <div className="toast" key={toast.id} role="status" aria-live="polite">
            <span className="toast-check" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="12" height="12">
                <path
                  d="M5 12.5l4.2 4.2L19 7"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span className="toast-text">{toast.text}</span>
          </div>
        )}

        <ThemeToggle theme={theme} onToggle={toggleTheme} />
      </div>
    </div>
  );
}
