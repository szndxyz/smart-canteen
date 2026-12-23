import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import Login from "./screens/Login";
import Home from "./screens/Home";
import Search from "./screens/Search";
import Product from "./screens/Product";
import Payment from "./screens/Payment";
import Popup from "./screens/Popup";
import Profile from "./screens/Profile";
import { cartCount, cartTotal, lineKey, type CartLine } from "./cart";
import { STUDENT_NAME } from "./data";

type Screen = "login" | "home" | "search" | "product" | "payment" | "popup" | "profile";

const KEY_SESSION = "sc2_student";
const KEY_CART = "sc2_cart";

// The 430px-wide design column is scaled to fill the viewport. u = design px -> css px.
// Height never drops below the 932px Figma frame, so bottom-anchored UI (CTAs,
// totals, cart FAB) stays intact and taller viewports simply gain extra space.
const DESIGN_W = 430;
const MIN_DESIGN_H = 932;
const MAX_U = 4;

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
  const [fit, setFit] = useState({ u: 1, dh: 932 });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const apply = () => {
      const vw = el.clientWidth || window.innerWidth;
      const vh = el.clientHeight || window.innerHeight;
      if (vw <= 0 || vh <= 0) return;
      const u = Math.min(vw / DESIGN_W, vh / MIN_DESIGN_H, MAX_U);
      setFit({ u, dh: vh / u });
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

  return { stageRef, ...fit };
}

export default function App() {
  const { stageRef, u, dh } = useStageFit();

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
  }, [productId, draftAddons, draftQty]);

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
  const theme = screen === "login" || screen === "profile" ? "green" : "white";

  return (
    <div
      ref={stageRef}
      className={`stage theme-${theme}`}
      style={{ "--u": u } as CSSProperties}
    >
      <div className="col" style={{ height: `${dh}px` }}>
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
      </div>
    </div>
  );
}
