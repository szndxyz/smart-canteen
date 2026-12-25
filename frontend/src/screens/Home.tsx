import type { CatalogItem, User } from "../api";
import { money } from "../cart";

type Props = {
  user: User;
  cartCount: number;
  items: CatalogItem[];
  state: "idle" | "loading" | "ready" | "error";
  error: string;
  onRetry: () => void;
  onOpenSearch: () => void;
  onOpenProfile: () => void;
  onOpenProduct: (id: string) => void;
  onOpenCart: () => void;
};

// Figma "Start page" — frame 2105:102.
// The start page shows 10 shop tiles (2 drinks, 2 snacks, 1 fruit, plus 5 more);
// names, prices and availability come from GET /api/menu.php.
const SHOP_CATEGORIES: Record<string, string> = {
  "sip-station": "Drinks",
  "bubble-bay": "Drinks",
  "crunch-corner": "Snacks",
  "snack-shack": "Snacks",
  "fresh-fruit": "Fruit",
  "burger-hub": "Meals",
  "noodle-nest": "Meals",
  "rice-bowl": "Meals",
  "sweet-spoon": "Desserts",
  "bakery-basket": "Bakery",
};
export default function Home({
  user,
  cartCount,
  items,
  state,
  error,
  onRetry,
  onOpenSearch,
  onOpenProfile,
  onOpenProduct,
  onOpenCart,
}: Props) {
  const showTiles = state === "ready";

  return (
    <section className="screen home-screen">
      <button
        type="button"
        className="glass name-pill"
        onClick={onOpenProfile}
        aria-label={`Open profile for ${user.username}`}
        title={user.username}
      >
        <span className="name-pill-avatar" aria-hidden="true">
          <span className="name-pill-initial">{user.username.slice(0, 1).toUpperCase()}</span>
          {user.avatar && (
            <img
              src={user.avatar}
              alt=""
              decoding="async"
              referrerPolicy="no-referrer"
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
            />
          )}
        </span>
        <span className="name-pill-text">{user.name}</span>
      </button>

      <button
        type="button"
        className="glass icon-circle search-circle"
        onClick={onOpenSearch}
        aria-label="Search"
      >
        <img src="/figma/start-group.svg" alt="" />
      </button>
      {/* the light/dark toggle is rendered globally by App, top-right */}

      {state === "error" && (
        <div className="home-state" role="alert">
          <span className="home-state-icon" aria-hidden="true">
            !
          </span>
          <p className="home-state-title">The menu is taking a break</p>
          <p className="home-state-text">{error || "Could not load today’s menu."}</p>
          <button type="button" className="ghost-btn" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}

      {!showTiles && state !== "error" && (
        <div className="home-grid" role="status" aria-live="polite">
          {Array.from({ length: 10 }).map((_, index) => (
            <div className="tile tile-skeleton" key={index} aria-hidden="true">
              <span className="skeleton sk-photo" />
              <span className="skeleton sk-name" />
              <span className="skeleton sk-price" />
            </div>
          ))}
          <span className="sr-only">Loading today’s shops…</span>
        </div>
      )}

      {showTiles && (
        <div className="home-grid">
          {items.slice(0, 10).map((item) => {
            const category = SHOP_CATEGORIES[item.id];
            return (
              <button
                type="button"
                key={item.id}
                className={"tile" + (item.available ? "" : " is-unavailable")}
                onClick={() => onOpenProduct(item.id)}
                disabled={!item.available}
                aria-label={
                  (item.available
                    ? `${item.name}, $${money(item.price)}`
                    : `${item.name}, sold out`) + (category ? `, ${category}` : "")
                }
              >
                <span className="tile-photo">
                  <img src={item.image} alt="" />
                </span>
                <span className="tile-name">{item.name}</span>
                <span className="tile-price">${money(item.price)}</span>
                {category && <span className="tile-category">{category}</span>}
                {!item.available && <span className="tile-soldout">Sold out</span>}
              </button>
            );
          })}
        </div>
      )}

      {showTiles && <img className="line6" src="/figma/line6.svg" alt="" />}

      <button type="button" className="glass icon-circle cart-fab" onClick={onOpenCart} aria-label="Cart">
        <img src="/figma/cart-icon.svg" alt="" />
        {cartCount > 0 && <span className="cart-badge">{cartCount > 99 ? "99+" : cartCount}</span>}
      </button>
    </section>
  );
}
