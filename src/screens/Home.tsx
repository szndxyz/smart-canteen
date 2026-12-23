import { MENU } from "../data";
import { money } from "../cart";

type Props = {
  name: string;
  cartCount: number;
  onOpenSearch: () => void;
  onOpenProfile: () => void;
  onOpenProduct: (id: string) => void;
  onOpenCart: () => void;
};

// Figma "Start page" — frame 2105:102.
// The 8 tiles sit on the exact Figma grid (x 49 / 228, y 114 / 294 / 474 / 654, 150x150);
// the file left them as empty rounded rectangles, so they carry the menu items here.
export default function Home({
  name,
  cartCount,
  onOpenSearch,
  onOpenProfile,
  onOpenProduct,
  onOpenCart,
}: Props) {
  return (
    <section className="screen home-screen">
      <button type="button" className="glass name-pill" onClick={onOpenProfile} aria-label="Open profile">
        {name}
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

      {MENU.map((item, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        return (
          <button
            type="button"
            key={item.id}
            className="tile"
            style={{ left: col ? 228 : 49, top: 114 + row * 180 }}
            onClick={() => onOpenProduct(item.id)}
          >
            <span className="tile-photo">
              <img src={item.image} alt="" />
            </span>
            <span className="tile-name">{item.name}</span>
            <span className="tile-price">${money(item.price)}</span>
          </button>
        );
      })}

      <img className="line6" src="/figma/line6.svg" alt="" />

      <button type="button" className="glass icon-circle cart-fab" onClick={onOpenCart} aria-label="Cart">
        <img src="/figma/cart-icon.svg" alt="" />
        {cartCount > 0 && <span className="cart-badge">{cartCount > 99 ? "99+" : cartCount}</span>}
      </button>
    </section>
  );
}
