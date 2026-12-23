import { SIDES, TOPPINGS, type Addon, getMenuItem } from "../data";
import { addonsPrice, money } from "../cart";

type Props = {
  itemId: string;
  qty: number;
  addons: string[];
  onBack: () => void;
  onQty: (qty: number) => void;
  onToggleAddon: (id: string) => void;
  onAddToCart: () => void;
};

// Figma "product 1" — frame 1:132.
// Toppings row (y 425, 99px cards, label y 70) carries the 7 veggie add-ons;
// Side options row (y 577, 116px cards, label y 87) carries the 5 side add-ons.
// Geometry in data.ts is lifted from the frame's generated CSS (inset expansions
// of the shadow SVGs already folded into left/top/width/height).
function AddonCard({
  addon,
  kind,
  selected,
  onToggle,
}: {
  addon: Addon;
  kind: "topping" | "side";
  selected: boolean;
  onToggle: () => void;
}) {
  const cardHeight = kind === "topping" ? 99 : 116;
  const topHeight = kind === "topping" ? 61 : 78;
  const bottomTop = kind === "topping" ? 30 : 47;
  const labelTop = kind === "topping" ? 70 : 87;

  return (
    <button
      type="button"
      className={`addon-card ${kind}${selected ? " is-selected" : ""}`}
      style={{ height: cardHeight }}
      onClick={onToggle}
      aria-pressed={selected}
      aria-label={`${addon.name} +$${money(addon.price)}`}
    >
      <span className="addon-bottom" style={{ top: bottomTop }} />
      <span className="addon-top" style={{ height: topHeight }} />
      {addon.shadows.map((s, i) => (
        <img
          key={i}
          className="addon-layer"
          src={s.src}
          alt=""
          style={{ left: s.left, top: s.top, width: s.width, height: s.height }}
        />
      ))}
      <img
        className="addon-layer addon-photo"
        src={addon.img.src}
        alt=""
        style={{
          left: addon.img.left,
          top: addon.img.top,
          width: addon.img.width,
          height: addon.img.height,
          transform: addon.img.rotate ? `rotate(${addon.img.rotate}deg)` : undefined,
        }}
      />
      <span className="addon-label" style={{ top: labelTop }}>
        {addon.name}
      </span>
      <img className="addon-badge" src="/figma/badge-plus.svg" alt="" style={{ top: labelTop - 1 }} />
    </button>
  );
}

export default function Product({
  itemId,
  qty,
  addons,
  onBack,
  onQty,
  onToggleAddon,
  onAddToCart,
}: Props) {
  const item = getMenuItem(itemId);
  const total = item.price * qty + addonsPrice(addons);
  const photoFit = itemId === "burger" ? "cover" : "contain";

  return (
    <section className="screen product-screen">
      <button type="button" className="bare-icon back-32" onClick={onBack} aria-label="Back">
        <img src="/figma/arrow-left.svg" alt="" />
      </button>

      <img className="burger-shadow" src="/figma/burger-shadow.svg" alt="" />
      <img className="product-photo" src={item.image} alt={item.name} style={{ objectFit: photoFit }} />

      <h1 className="product-title">{item.name}</h1>
      <p className="product-price">${money(item.price)}</p>

      <p className="row-label toppings-label">Toppings</p>
      <div className="addon-row toppings-row">
        {TOPPINGS.map((a) => (
          <AddonCard
            key={a.id}
            addon={a}
            kind="topping"
            selected={addons.includes(a.id)}
            onToggle={() => onToggleAddon(a.id)}
          />
        ))}
      </div>

      <p className="row-label sides-label">Side options</p>
      <div className="addon-row sides-row">
        {SIDES.map((a) => (
          <AddonCard
            key={a.id}
            addon={a}
            kind="side"
            selected={addons.includes(a.id)}
            onToggle={() => onToggleAddon(a.id)}
          />
        ))}
      </div>

      <img className="line6" src="/figma/line6.svg" alt="" />

      <p className="portion-label">Portion</p>
      <button
        type="button"
        className="qty-minus"
        onClick={() => onQty(Math.max(1, qty - 1))}
        aria-label="Decrease portion"
        disabled={qty <= 1}
      >
        <img src="/figma/minus-btn.svg" alt="" />
      </button>
      <span className="qty-count" aria-live="polite">
        {qty}
      </span>
      <button
        type="button"
        className="qty-plus"
        onClick={() => onQty(Math.min(99, qty + 1))}
        aria-label="Increase portion"
      >
        <img src="/figma/plus-icon.svg" alt="" />
      </button>

      <p className="total-label">Total</p>
      <p className="total-value">
        <span className="cur">$</span>
        <span className="amt">{money(total)}</span>
      </p>

      <button type="button" className="glass-prominent cta-btn add-btn" onClick={onAddToCart}>
        Add to cart
      </button>
    </section>
  );
}
