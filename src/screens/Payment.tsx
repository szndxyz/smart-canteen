import { lineTotal, money, type CartLine } from "../cart";
import { ADDONS_BY_ID, STORE_NAME, getMenuItem } from "../data";

type Props = {
  cart: CartLine[];
  total: number;
  count: number;
  onBack: () => void;
  onRemove: (key: string) => void;
  onQty: (key: string, qty: number) => void;
  onSubmit: () => void;
};

// Figma "Payment" — frame 1:499. Between the divider (y 359) and the total block
// the screen lists what is actually in the cart: one row per line with the item
// photo, name, chosen add-ons, a quantity stepper, line total, and a remove button.
export default function Payment({ cart, total, count, onBack, onRemove, onQty, onSubmit }: Props) {
  const empty = count <= 0;
  return (
    <section className="screen payment-screen">
      <button type="button" className="bare-icon back-32" onClick={onBack} aria-label="Back">
        <img src="/figma/arrow-left.svg" alt="" />
      </button>

      <img className="store-circle" src="/figma/store-circle.svg" alt="" />
      <svg className="store-glyph" viewBox="0 0 24 24" aria-hidden="true">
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

      <div className="store-pill">{STORE_NAME}</div>
      <img className="pay-line" src="/figma/line15.svg" alt="" />

      <div className="pay-cart" aria-label="Cart items">
        {cart.length === 0 ? (
          <p className="pay-empty">Your cart is empty.</p>
        ) : (
          cart.map((line) => {
            const item = getMenuItem(line.itemId);
            const addonNames = line.addons
              .map((id) => ADDONS_BY_ID[id]?.name)
              .filter((n): n is string => Boolean(n));
            return (
              <div className="pay-row" key={line.key}>
                <span className="pay-row-photo">
                  <img src={item.image} alt="" />
                </span>
                <span className="pay-row-text">
                  <span className="pay-row-name">{item.name}</span>
                  {addonNames.length > 0 && (
                    <span className="pay-row-addons">{addonNames.join(", ")}</span>
                  )}
                </span>
                <span className="pay-row-side">
                  <span className="pay-row-price">${money(lineTotal(line))}</span>
                  <span className="pay-row-step">
                    <button
                      type="button"
                      className="pay-step-btn"
                      onClick={() => onQty(line.key, line.qty - 1)}
                      aria-label={`Decrease ${item.name} quantity`}
                    >
                      −
                    </button>
                    <span className="pay-step-qty" aria-label={`Quantity ${line.qty}`}>
                      {line.qty}
                    </span>
                    <button
                      type="button"
                      className="pay-step-btn"
                      onClick={() => onQty(line.key, line.qty + 1)}
                      aria-label={`Increase ${item.name} quantity`}
                    >
                      +
                    </button>
                  </span>
                </span>
                <button
                  type="button"
                  className="pay-row-remove"
                  onClick={() => onRemove(line.key)}
                  aria-label={`Remove ${item.name} from cart`}
                >
                  <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                    <path
                      d="M6 6l12 12M18 6L6 18"
                      stroke="currentColor"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
              </div>
            );
          })
        )}
      </div>

      <p className="pay-total-label">Total price</p>
      <p className="pay-total">
        <span className="cur">$</span>
        {money(total)}
      </p>

      <button
        type="button"
        className={"glass-prominent cta-btn submit-btn" + (empty ? " is-empty" : "")}
        onClick={onSubmit}
        disabled={empty}
      >
        Submit Order
      </button>
    </section>
  );
}
