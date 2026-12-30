import type { CatalogItem, CatalogProduct, User } from "../api";
import { imgUrl } from "../assets";
import { money } from "../cart";
import { useImagesLoaded } from "../hooks";
import { SHOP_CATEGORIES } from "../shops";
import "./Home.css";

type Props = {
  user: User;
  cartCount: number;
  items: CatalogItem[];
  products: CatalogProduct[];
  state: "idle" | "loading" | "ready" | "error";
  error: string;
  onRetry: () => void;
  onOpenSearch: () => void;
  onOpenProfile: () => void;
  onOpenShop: (id: string) => void;
  onOpenCart: () => void;
};





export default function Home({
  user,
  cartCount,
  items,
  products,
  state,
  error,
  onRetry,
  onOpenSearch,
  onOpenProfile,
  onOpenShop,
  onOpenCart,
}: Props) {
  const showTiles = state === "ready";
  const firstRowImages = items.slice(0, 4).map((item) => imgUrl(item.image));
  const imagesReady = useImagesLoaded(firstRowImages, showTiles);
  const cartReady = showTiles && imagesReady;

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
              loading="lazy"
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
          {items.map((item) => {
            const category = item.category || SHOP_CATEGORIES[item.id];
            const count = products.filter((p) => p.shopId === item.id && p.available).length;
            return (
              <button
                type="button"
                key={item.id}
                className={"tile" + (item.available ? "" : " is-unavailable")}
                onClick={() => onOpenShop(item.id)}
                disabled={!item.available}
                aria-label={
                  (item.available ? item.name : `${item.name}, sold out`) +
                  (category ? `, ${category}` : "")
                }
              >
                <span className="tile-photo">
                  <img src={imgUrl(item.image)} alt="" loading="lazy" decoding="async" width={58} height={58} />
                </span>
                <span className="tile-name">{item.name}</span>
                <span className="tile-price">
                  {products.length > 0 ? `${count} ${count === 1 ? "item" : "items"}` : `$${money(item.price)}`}
                </span>
                {category && <span className="tile-category">{category}</span>}
                {!item.available && <span className="tile-soldout">Sold out</span>}
              </button>
            );
          })}
        </div>
      )}

      {showTiles && <img className="line6" src="/figma/line6.svg" alt="" />}

      {cartReady && (
        <button type="button" className="glass icon-circle cart-fab" onClick={onOpenCart} aria-label="Cart">
          <img src="/figma/cart-icon.svg" alt="" />
          {cartCount > 0 && <span className="cart-badge">{cartCount > 99 ? "99+" : cartCount}</span>}
        </button>
      )}
    </section>
  );
}
