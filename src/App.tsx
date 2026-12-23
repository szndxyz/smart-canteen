import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import Login from "./screens/Login";
import Home from "./screens/Home";
import Search from "./screens/Search";
import Product from "./screens/Product";
import Payment from "./screens/Payment";
import Popup from "./screens/Popup";
import Profile from "./screens/Profile";
import ThemeToggle, { type Theme } from "./components/ThemeToggle";
import { cartCount, cartTotal, lineKey, type CartLine } from "./cart";
import { STUDENT_NAME, getMenuItem } from "./data";

type Screen = "login" | "home" | "search" | "product" | "payment" | "popup" | "profile";

const KEY_SESSION = "sc2_student";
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
      const vh = (el.clientHeight || window.innerHeight) - pt - pb;
      if (vw <= 0 || vh <= 0) return;
      setU(Math.min(vw / DESIGN_W, vh / DESIGN_H));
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

  return { stageRef, u };
}

export default function App() {
  const { stageRef, u } = useStageFit();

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
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === "dark" ? "light" : "dark"));
  }, []);

  const [studentId, setStudentId] = useState<string>(() => {
    try {
      return localStorage.getItem(KEY_SESSION) ?? "";
    } catch {
      return "";
    }
  });
  const [screen, setScreen] = useState<Screen>(() => {
    try {
      return localStorage.getItem(KEY_SESSION) ? "home" : "login";
    } catch {
      return "login";
    }
  });

  const [cart, setCart] = useState<CartLine[]>(() => readStore<CartLine[]>(KEY_CART, []));
  const [productId, setProductId] = useState("burger");
  const [draftQty, setDraftQty] = useState(2);
  const [draftAddons, setDraftAddons] = useState<string[]>([]);

  // Snackbar shown after "Add to cart": re-keyed on every add so the animation
  // replays, auto-dismissed after 2.2 s.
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

  useEffect(() => {
    try {
      localStorage.setItem(KEY_CART, JSON.stringify(cart));
    } catch {
      /* storage full or blocked — cart still lives in memory */
    }
  }, [cart]);

  const handleLogin = useCallback((id: string) => {
    setStudentId(id);
    try {
      localStorage.setItem(KEY_SESSION, id);
    } catch {
      /* ignore */
    }
    setScreen("home");
  }, []);

  const openProduct = useCallback((id: string) => {
    setProductId(id);
    setDraftQty(2);
    setDraftAddons([]);
    setScreen("product");
  }, []);

  const toggleAddon = useCallback((id: string) => {
    setDraftAddons((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }, []);

  const addToCart = useCallback(() => {
    const key = lineKey(productId, draftAddons);
    setCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, qty: l.qty + draftQty } : l));
      }
      return [...prev, { key, itemId: productId, qty: draftQty, addons: draftAddons }];
    });
    // Stay on the product screen: the cart is one tap away on Home (FAB).
    showToast(`${getMenuItem(productId).name} added to cart`);
  }, [productId, draftAddons, draftQty, showToast]);

  const removeLine = useCallback((key: string) => {
    setCart((prev) => prev.filter((l) => l.key !== key));
  }, []);

  const setLineQty = useCallback((key: string, qty: number) => {
    setCart((prev) =>
      qty <= 0
        ? prev.filter((l) => l.key !== key)
        : prev.map((l) => (l.key === key ? { ...l, qty: Math.min(99, qty) } : l)),
    );
  }, []);

  const submitOrder = useCallback(() => {
    setScreen("popup");
  }, []);

  const goBackHome = useCallback(() => {
    setCart([]);
    setScreen("home");
  }, []);

  const logout = useCallback(() => {
    setStudentId("");
    setCart([]);
    try {
      localStorage.removeItem(KEY_SESSION);
    } catch {
      /* ignore */
    }
    setScreen("login");
  }, []);

  const total = cartTotal(cart);
  const count = cartCount(cart);
  const pillName = studentId || "Name";
  const tone = screen === "login" || screen === "profile" ? "green" : "white";

  return (
    <div
      ref={stageRef}
      className={`stage tone-${tone}`}
      style={{ "--u": u } as CSSProperties}
    >
      <div className="col">
        {screen === "login" && <Login onLogin={handleLogin} />}

        {screen === "home" && (
          <Home
            name={pillName}
            cartCount={count}
            onOpenSearch={() => setScreen("search")}
            onOpenProfile={() => setScreen("profile")}
            onOpenProduct={openProduct}
            onOpenCart={() => setScreen("payment")}
          />
        )}

        {screen === "search" && (
          <Search onBack={() => setScreen("home")} onOpenProduct={openProduct} />
        )}

        {screen === "product" && (
          <Product
            itemId={productId}
            qty={draftQty}
            addons={draftAddons}
            onBack={() => setScreen("home")}
            onQty={setDraftQty}
            onToggleAddon={toggleAddon}
            onAddToCart={addToCart}
          />
        )}

        {(screen === "payment" || screen === "popup") && (
          <Payment
            cart={cart}
            total={total}
            count={count}
            onBack={() => setScreen("home")}
            onRemove={removeLine}
            onQty={setLineQty}
            onSubmit={submitOrder}
          />
        )}

        {screen === "popup" && <Popup onGoBack={goBackHome} />}

        {screen === "profile" && (
          <Profile name={STUDENT_NAME} onBack={() => setScreen("home")} onLogout={logout} />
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
