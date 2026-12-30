import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ApiError,
  api,
  errorMessage,
  type Catalog,
  type Order,
  type User,
} from "./api";
import ThemeToggle, { type Theme } from "./components/ThemeToggle";
import type { ToastKind } from "./components/Toast";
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
import Login from "./screens/Login";
import type { DisplayAddon } from "./screens/Product";
import { SHOP_CATEGORIES } from "./shops";
import { useOnline } from "./hooks";

const Home = lazy(() => import("./screens/Home"));
const Shop = lazy(() => import("./screens/Shop"));
const Search = lazy(() => import("./screens/Search"));
const Product = lazy(() => import("./screens/Product"));
const Payment = lazy(() => import("./screens/Payment"));
const Popup = lazy(() => import("./screens/Popup"));
const Profile = lazy(() => import("./screens/Profile"));
const StaffPortal = lazy(() => import("./screens/StaffPortal"));
const Toast = lazy(() => import("./components/Toast"));

type CustomerScreen = "login" | "home" | "shop" | "search" | "product" | "payment" | "profile";
type CatalogState = "idle" | "loading" | "ready" | "error";
type OrderPopupState = { phase: "loading" | "success" | "error"; error?: string };

const KEY_CART = "sc2_cart";
const KEY_THEME = "sc2_theme";
const KEY_CATALOG = "sc2_catalog_v1";
const CATALOG_CACHE_MS = 5 * 60 * 1000;
const CUSTOMER_SCREENS: CustomerScreen[] = [
  "login",
  "home",
  "shop",
  "search",
  "product",
  "payment",
  "profile",
];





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

function displayAddons(catalog: Catalog, kind: "topping" | "side", shopId: string): DisplayAddon[] {
  return catalog.addons.flatMap((addon) => {
    if (addon.kind !== kind || !addon.available) return [];
    // Only add-ons that relate to the shop of the product being viewed.
    if (!(addon.shopIds ?? []).includes(shopId)) return [];
    const visual = ADDON_VISUALS[addon.id];
    if (!visual) return [];
    return [{ id: addon.id, name: addon.name, price: addon.price, visual }];
  });
}


function productAddons(
  catalog: Catalog,
  kind: "topping" | "side",
  productId: string,
): DisplayAddon[] {
  return (catalog.productOptions ?? []).flatMap((option) => {
    if (option.productId !== productId || !option.available) return [];
    if (option.kind !== (kind === "topping" ? "extra" : "side")) return [];
    return [{ id: option.id, name: option.name, price: option.price }];
  });
}

function useStageFit() {
  const stageRef = useRef<HTMLDivElement>(null);
  const [u, setU] = useState(1);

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
      // The stage is as tall as the large viewport so the page paints behind
      // Safari's bars. Fit the frame to the visible viewport (between the bars)
      // so nothing sits under them.
      const visibleHeight =
        Math.min(el.clientHeight || window.innerHeight, window.visualViewport?.height ?? window.innerHeight) ||
        window.innerHeight;
      const vh = visibleHeight - pt - pb;
      if (vw <= 0 || vh <= 0) return;
      // Keep the frame upright on every screen (PC, tablet, phone) and fit it
      // inside the viewport. Rotating the frame made PC text sideways.
      setU(Math.min(vw / DESIGN_W, vh / DESIGN_H));
    };

    apply();
    const onResize = () => window.requestAnimationFrame(apply);
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    window.visualViewport?.addEventListener("resize", onResize);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      window.visualViewport?.removeEventListener("resize", onResize);
    };
  }, []);

  return { stageRef, u };
}

export default function App() {
  const { stageRef, u } = useStageFit();
  const online = useOnline();

  // ---------- theme ----------
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      return localStorage.getItem(KEY_THEME) === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });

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
  const [shopId, setShopId] = useState("");
  const [productId, setProductId] = useState("");
  const [productFrom, setProductFrom] = useState<"home" | "shop" | "search">("home");
  const [draftQty, setDraftQty] = useState(1);
  const [draftAddons, setDraftAddons] = useState<string[]>([]);
  const [orderPopup, setOrderPopup] = useState<OrderPopupState | null>(null);
  const submitting = orderPopup?.phase === "loading";
  const [orderError, setOrderError] = useState("");
  const [lastOrder, setLastOrder] = useState<Order | null>(null);
  const [loginNotice, setLoginNotice] = useState("");

  // Restore the PHP session (and SPA route) on first load / Retry.
  useEffect(() => {
    let cancelled = false;
    setAuthChecked(false);
    setBootError("");

    if (typeof navigator !== "undefined" && navigator.cookieEnabled === false) {
      setBootError("Cookies are turned off. Turn on cookies for this site, then try again.");
      setAuthChecked(true);
      return;
    }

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
    let cached: Catalog | null = null;
    try {
      const raw = sessionStorage.getItem(KEY_CATALOG);
      if (raw) {
        const parsed = JSON.parse(raw) as { at?: number; data?: Catalog };
        if (parsed.data && typeof parsed.at === "number" && Date.now() - parsed.at < CATALOG_CACHE_MS) {
          cached = parsed.data;
        }
      }
    } catch {
      cached = null;
    }
    if (cached) {
      setCatalog(cached);
      setCatalogState("ready");
      setCatalogError("");
      setCart((prev) => normalizeCart(prev, cached as Catalog));
    } else {
      setCatalogState("loading");
      setCatalogError("");
    }
    try {
      const nextCatalog = await api.catalog();
      setCatalog(nextCatalog);
      setCatalogState("ready");
      setCatalogError("");
      setCart((prev) => normalizeCart(prev, nextCatalog));
      try {
        sessionStorage.setItem(KEY_CATALOG, JSON.stringify({ at: Date.now(), data: nextCatalog }));
      } catch {
        /* storage denied; keep the in-memory catalog */
      }
    } catch (err) {
      if (cached) return;
      setCatalogError(errorMessage(err));
      setCatalogState("error");
    }
  }, []);

  useEffect(() => {
    if (user?.role === "customer" && screen !== "login" && catalogState === "idle") {
      void loadCatalog();
    }
  }, [user, screen, catalogState, loadCatalog]);

  useEffect(() => {
    if (online && user?.role === "customer" && (catalogState === "error" || catalogState === "idle")) {
      void loadCatalog();
    }
  }, [online, user, catalogState, loadCatalog]);

  const submittingRef = useRef(submitting);
  submittingRef.current = submitting;
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const historyReady = useRef(false);
  const historyInternal = useRef(false);

  useEffect(() => {
    if (user?.role !== "customer") {
      historyReady.current = false;
      return;
    }
    if (!historyReady.current) {
      historyReady.current = true;
      window.history.replaceState({ sc: screen }, "");
      return;
    }
    if (historyInternal.current) {
      historyInternal.current = false;
      return;
    }
    window.history.pushState({ sc: screen }, "");
  }, [screen, user]);

  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      if (user?.role !== "customer") return;
      if (submittingRef.current) {
        window.history.pushState({ sc: screenRef.current }, "");
        return;
      }
      const state = event.state as { sc?: string } | null;
      const next = state && CUSTOMER_SCREENS.includes(state.sc as CustomerScreen)
        ? (state.sc as CustomerScreen)
        : "home";
      if (next === screenRef.current) return;
      historyInternal.current = true;
      if (screenRef.current === "payment" && next !== "payment") {
        setOrderPopup(null);
        setOrderError("");
      }
      setScreen(next);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [user]);

  useEffect(() => {
    if (!submitting) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [submitting]);

  const book = useMemo(() => (catalog ? buildPriceBook(catalog) : EMPTY_BOOK), [catalog]);
  const products = useMemo(() => catalog?.products ?? [], [catalog]);

  const activeShop = useMemo(
    () => catalog?.items.find((item) => item.id === shopId) ?? null,
    [catalog, shopId],
  );
  const activeProduct = useMemo(
    () => products.find((product) => product.id === productId) ?? null,
    [products, productId],
  );

  // Toppings/extras and side options: the product's own options first, then the
  // shop's add-ons.
  const toppings = useMemo(
    () =>
      catalog && activeProduct
        ? [
            ...productAddons(catalog, "topping", activeProduct.id),
            ...displayAddons(catalog, "topping", activeProduct.shopId),
          ]
        : [],
    [catalog, activeProduct],
  );
  const sides = useMemo(
    () =>
      catalog && activeProduct
        ? [
            ...productAddons(catalog, "side", activeProduct.id),
            ...displayAddons(catalog, "side", activeProduct.shopId),
          ]
        : [],
    [catalog, activeProduct],
  );

  useEffect(() => {
    if (screen === "product" && catalog && !activeProduct) {
      setScreen("home");
    }
  }, [screen, catalog, activeProduct]);

  useEffect(() => {
    if (screen === "shop" && catalog && !activeShop) {
      setScreen("home");
    }
  }, [screen, catalog, activeShop]);

  // ---------- toast (React Bits SwipeToast; it closes itself) ----------
  const [toast, setToast] = useState<{ id: number; kind: ToastKind; text: string } | null>(null);
  const showToast = useCallback((text: string, kind: ToastKind = "success") => {
    setToast({ id: Date.now(), kind, text });
  }, []);
  const dismissToast = useCallback((id: number) => {
    setToast((current) => (current && current.id === id ? null : current));
  }, []);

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
    setOrderPopup(null);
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
    async (username: string) => {
      // Students sign in with only their student number (no password).
      const result = await api.login("customer", username);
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
      setOrderPopup(null);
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
    setOrderPopup(null);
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
    setOrderPopup(null);
    setLoginNotice("Your session expired. Please sign in again.");
  }, []);

  const exitStaffPortal = useCallback(() => {
    if (user && user.role !== "customer") {
      void handleLogout();
    }
    window.location.hash = "";
  }, [user, handleLogout]);

  // ---------- cart + navigation ----------
  const openShop = useCallback(
    (id: string) => {
      const shop = catalog?.items.find((candidate) => candidate.id === id);
      if (!shop || !shop.available) return;
      setShopId(id);
      setScreen("shop");
    },
    [catalog],
  );

  const openProduct = useCallback(
    (id: string) => {
      const product = catalog?.products?.find((candidate) => candidate.id === id);
      if (!product || !product.available) return;
      setProductFrom(screen === "shop" || screen === "search" ? screen : "home");
      setProductId(id);
      setDraftQty(1);
      setDraftAddons([]);
      setOrderError("");
      setScreen("product");
    },
    [catalog, screen],
  );

  const backFromProduct = useCallback(() => {
    if (productFrom === "search") {
      setScreen("search");
      return;
    }
    if (productFrom === "shop" && activeProduct) {
      setShopId(activeProduct.shopId);
      setScreen("shop");
      return;
    }
    setScreen("home");
  }, [productFrom, activeProduct]);

  const toggleAddon = useCallback((id: string) => {
    setDraftAddons((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const addToCart = useCallback(() => {
    if (!activeProduct) return;
    const cleanAddons: string[] = [];
    for (const id of draftAddons) {
      const addon = book.addons[id];
      if (!addon || !addon.available) continue;
      if (addon.productId) {
        if (addon.productId !== activeProduct.id) continue;
      } else if (!(addon.shopIds ?? []).includes(activeProduct.shopId)) {
        continue;
      }
      if (!cleanAddons.includes(id)) cleanAddons.push(id);
    }
    const key = lineKey(activeProduct.id, cleanAddons);
    setCart((prev) => {
      const existing = prev.find((line) => line.key === key);
      if (existing) {
        return prev.map((line) =>
          line.key === key ? { ...line, qty: Math.min(99, line.qty + draftQty) } : line,
        );
      }
      return [...prev, { key, itemId: activeProduct.id, qty: draftQty, addons: cleanAddons }];
    });
    // Stay on the product screen: the cart is one tap away on Home (FAB).
    showToast(`${activeProduct.name} added to cart`);
  }, [activeProduct, draftAddons, draftQty, book, showToast]);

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
    setOrderPopup({ phase: "loading" });
    setOrderError("");
    try {
      const draft = cart.map((line) => ({
        itemId: line.itemId,
        qty: line.qty,
        addons: line.addons,
      }));
      const result = await api.createOrder(draft);
      setLastOrder(result.order);
      setOrderPopup({ phase: "success" });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleSessionExpired();
        return;
      }
      const message = errorMessage(err);
      setOrderError(message);
      // The ring turns into an X, then the popup shows this message.
      setOrderPopup({ phase: "error", error: message });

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
    }
  }, [cart, submitting, handleSessionExpired]);

  const goBackHome = useCallback(() => {
    setCart([]);
    setLastOrder(null);
    setOrderError("");
    setOrderPopup(null);
    setScreen("home");
  }, []);

  const total = cartTotal(cart, book);
  const count = cartCount(cart);

  const isStaffView =
    hash.replace(/^#\/?/, "").toLowerCase().startsWith("staff") ||
    (user !== null && user.role !== "customer");

  // The green screens are the boot, login and profile screens.
  const tone: "green" | "white" =
    !isStaffView && (!authChecked || !!bootError || screen === "login" || screen === "profile")
      ? "green"
      : "white";

  // Colour the browser / phone top bar (and the area below a short page) to
  // match the current screen. On the green screens the page background used to
  // stay white, so phones showed a white status bar / address bar above green.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(KEY_THEME, theme);
    } catch {
      /* ignore */
    }
    // The phone status bar and the browser's bottom search bar are see-through
    // glass. No fixed strip paints a solid colour at the screen edges any more:
    // the page canvas (html/body) carries the current screen background, so the
    // bars show the page behind them, like commit 75e33ce but transparent.
    const pageColor = tone === "green" ? "#40b829" : theme === "dark" ? "#0f130f" : "#ffffff";
    const pageImage =
      tone === "green"
        ? "radial-gradient(120% 85% at 50% 42%, #288c41 0%, #39aa32 50%, #4ac724 100%)"
        : "none";
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", "transparent");
    const statusBar = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
    if (statusBar) {
      statusBar.setAttribute(
        "content",
        tone === "green" ? "black-translucent" : theme === "dark" ? "black" : "default",
      );
    }
    // Safari and Chrome keep the original page colour unless the root
    // colour-scheme and background are updated explicitly when the screen or
    // theme changes. The colour also paints the page canvas behind the bars.
    document.documentElement.style.colorScheme = theme;
    document.documentElement.style.backgroundColor = pageColor;
    document.documentElement.style.backgroundImage = pageImage;
    if (document.body) {
      document.body.style.backgroundColor = pageColor;
      document.body.style.backgroundImage = pageImage;
    }
  }, [theme, tone]);

  // ---------- boot / connection error screen ----------
  if (!authChecked || bootError) {
    return (
      <div ref={stageRef} className="stage tone-green" style={{ "--u": u } as CSSProperties}>
        {!online && <div className="offline-bar" role="status">You are offline</div>}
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
                <div className="boot-skeleton" role="status" aria-live="polite">
                  <span className="skeleton sk-boot-brand" />
                  <span className="skeleton sk-boot-sub" />
                  <span className="skeleton sk-boot-field" />
                  <span className="skeleton sk-boot-btn" />
                  <span className="sr-only">Opening the canteen…</span>
                </div>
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
      <Suspense fallback={<div className="screen" aria-busy="true" />}>
        <StaffPortal
          user={user}
          theme={theme}
          onToggleTheme={toggleTheme}
          onStaffLogin={handleStaffLogin}
          onLogout={handleLogout}
          onExit={exitStaffPortal}
        />
      </Suspense>
    );
  }

  // ---------- customer app (szndxyz Figma frame) ----------
  return (
    <div ref={stageRef} className={`stage tone-${tone}`} style={{ "--u": u } as CSSProperties}>
      {!online && <div className="offline-bar" role="status">You are offline</div>}
      <div className="col">
        {screen === "login" && (
          <Login notice={loginNotice} onLogin={handleLogin} />
        )}

        <Suspense fallback={<div className="screen" aria-busy="true" />}>
        {screen === "home" && user?.role === "customer" && (
          <Home
            user={user}
            cartCount={count}
            items={catalog?.items ?? []}
            products={products}
            state={catalogState}
            error={catalogError}
            onRetry={() => void loadCatalog()}
            onOpenSearch={() => setScreen("search")}
            onOpenProfile={() => setScreen("profile")}
            onOpenShop={openShop}
            onOpenCart={() => {
              setOrderError("");
              setScreen("payment");
            }}
          />
        )}

        {screen === "shop" && user?.role === "customer" && activeShop && (
          <Shop
            shop={activeShop}
            category={activeShop.category || SHOP_CATEGORIES[activeShop.id]}
            products={products.filter((product) => product.shopId === activeShop.id)}
            cartCount={count}
            onBack={() => setScreen("home")}
            onOpenProduct={openProduct}
            onOpenCart={() => {
              setOrderError("");
              setScreen("payment");
            }}
          />
        )}

        {screen === "search" && user?.role === "customer" && (
          <Search
            products={products}
            loading={catalogState === "loading" || catalogState === "idle"}
            onBack={() => setScreen("home")}
            onOpenProduct={openProduct}
          />
        )}

        {screen === "product" && user?.role === "customer" && activeProduct && (
          <Product
            item={activeProduct}
            toppings={toppings}
            sides={sides}
            qty={draftQty}
            addons={draftAddons}
            onBack={backFromProduct}
            onQty={setDraftQty}
            onToggleAddon={toggleAddon}
            onAddToCart={addToCart}
          />
        )}

        {screen === "payment" && user?.role === "customer" && (
          <Payment
            cart={cart}
            book={book}
            total={total}
            count={count}
            submitting={submitting}
            error={orderError}
            onBack={() => {
              if (submitting) return;
              setOrderError("");
              setScreen("home");
            }}
            onRemove={removeLine}
            onQty={setLineQty}
            onSubmit={() => void submitOrder()}
          />
        )}

        {screen === "payment" && user?.role === "customer" && orderPopup && (
          <Popup
            phase={orderPopup.phase}
            order={lastOrder}
            error={orderPopup.error ?? orderError}
            onGoBack={goBackHome}
            onClose={() => setOrderPopup(null)}
          />
        )}

        {screen === "profile" && user?.role === "customer" && (
          <Profile
            user={user}
            onBack={() => setScreen("home")}
            onLogout={() => void handleLogout()}
            onSessionExpired={handleSessionExpired}
          />
        )}

        </Suspense>

        {toast && (
          <Suspense fallback={null}>
            <Toast
              key={toast.id}
              kind={toast.kind}
              text={toast.text}
              onClose={() => dismissToast(toast.id)}
            />
          </Suspense>
        )}

        <ThemeToggle theme={theme} onToggle={toggleTheme} />
      </div>
    </div>
  );
}
