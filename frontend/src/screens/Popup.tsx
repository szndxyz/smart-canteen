import type { Order } from "../api";
import { money } from "../cart";

type Props = {
  order: Order;
  onGoBack: () => void;
};

// Figma "Pop up message" — frame 1:547.
// Displayed only after POST /api/orders/create.php has committed the order + bill.
export default function Popup({ order, onGoBack }: Props) {
  return (
    <div className="screen popup-overlay" role="dialog" aria-modal="true" aria-labelledby="popup-title">
      <div className="popup-card">
        <img className="popup-circle" src="/figma/success-circle.svg" alt="" />
        <img className="popup-check" src="/figma/check.svg" alt="" />
        <h2 id="popup-title" className="popup-title">
          Success !
        </h2>
        <p className="popup-body">
          Order <strong className="popup-code">{order.code}</strong> has been sent to the kitchen.
          <br />
          Total <strong className="popup-total">${money(order.total)}</strong> — pay at the counter when you
          collect it.
        </p>
        <button type="button" className="popup-btn" onClick={onGoBack}>
          Go Back
        </button>
      </div>
    </div>
  );
}
