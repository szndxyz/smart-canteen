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
// The 8 tiles sit on the exact Figma grid (x 49 / 228, y 114 / 294 / 474 / 654, 150x150);
// names, prices and availability now come from GET /api/menu.php.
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

      {!showTiles && (
        <div className="home-state" role="status" aria-live="polite">
          {state === "error" ? (
            <>
              <span className="home-state-icon" aria-hidden="true">
                !
              </span>
              <p className="home-state-title">The menu is taking a break</p>
              <p className="home-state-text">{error || "Could not load today’s menu."}</p>
              <button type="button" className="ghost-btn" onClick={onRetry}>
                Try again
              </button>
            </>
          ) : (
            <>
              <span className="spinner" aria-hidden="true" />
              <p className="home-state-title">Loading today’s menu…</p>
              <p className="home-state-text">Fresh from the canteen kitchen.</p>
            </>
          )}
        </div>
      )}

      {showTiles &&
        items.map((item, i) => {
          const col = i % 2;
          const row = Math.floor(i / 2);
          return (
            <button
              type="button"
              key={item.id}
              className={"tile" + (item.available ? "" : " is-unavailable")}
              style={{ left: col ? 228 : 49, top: 114 + row * 180 }}
              onClick={() => onOpenProduct(item.id)}
              disabled={!item.available}
              aria-label={
                item.available
                  ? `${item.name}, $${money(item.price)}`
                  : `${item.name}, sold out`
              }
            >
              <span className="tile-photo">
                <img src={item.image} alt="" />
              </span>
              <span className="tile-name">{item.name}</span>
              <span className="tile-price">${money(item.price)}</span>
              {!item.available && <span className="tile-soldout">Sold out</span>}
            </button>
          );
        })}

      {showTiles && <img className="line6" src="/figma/line6.svg" alt="" />}

      <button type="button" className="glass icon-circle cart-fab" onClick={onOpenCart} aria-label="Cart">
        <img src="/figma/cart-icon.svg" alt="" />
        {cartCount > 0 && <span className="cart-badge">{cartCount > 99 ? "99+" : cartCount}</span>}
      </button>
    </section>
  );
}
