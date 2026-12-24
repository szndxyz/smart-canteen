import { lineTotal, money, type CartLine, type PriceBook } from "../cart";
import { STORE_NAME } from "../data";

type Props = {
  cart: CartLine[];
  book: PriceBook;
  total: number;
  count: number;
  submitting: boolean;
  error: string;
  onBack: () => void;
  onRemove: (key: string) => void;
  onQty: (key: string, qty: number) => void;
  onSubmit: () => void;
};

// Figma "Payment" — frame 1:499. Between the divider (y 359) and the total block
// the screen lists what is actually in the cart: one row per line with the item
// photo, name, chosen add-ons, a quantity stepper, line total, and a remove button.
// "Submit Order" now creates an order and bill in the PHP/MySQL backend.
export default function Payment({
  cart,
  book,
  total,
  count,
  submitting,
  error,
  onBack,
  onRemove,
  onQty,
  onSubmit,
}: Props) {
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

      <div className={"pay-cart" + (error ? " has-error" : "")} aria-label="Cart items">
        {cart.length === 0 ? (
          <p className="pay-empty">Your cart is empty.</p>
        ) : (
          cart.map((line) => {
            const item = book.items[line.itemId];
            if (!item) return null;
            const addonNames = line.addons
              .map((id) => book.addons[id]?.name)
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
                  <span className="pay-row-price">${money(lineTotal(line, book))}</span>
                  <span className="pay-row-step">
                    <button
                      type="button"
                      className="pay-step-btn"
                      onClick={() => onQty(line.key, line.qty - 1)}
                      aria-label={`Decrease ${item.name} quantity`}
                      disabled={submitting}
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
                      disabled={submitting}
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
                  disabled={submitting}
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

      {error && (
        <p className="pay-error" role="alert">
          {error}
        </p>
      )}

      <p className="pay-total-label">Total price</p>
      <p className="pay-total">
        <span className="cur">$</span>
        {money(total)}
      </p>

      <button
        type="button"
        className={"glass-prominent cta-btn submit-btn" + (empty ? " is-empty" : "")}
        onClick={onSubmit}
        disabled={empty || submitting}
      >
        {submitting ? "Placing order…" : "Submit Order"}
      </button>
    </section>
  );
}
