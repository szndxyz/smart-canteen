import type { Order } from "../api";
import { money } from "../cart";
import FeedbackPopup, { type PopupPhase } from "../components/FeedbackPopup";

type Props = {
  phase: PopupPhase;
  order: Order | null;
  error: string;
  onGoBack: () => void;
  onClose: () => void;
};





export default function Popup({ phase, order, error, onGoBack, onClose }: Props) {
  const success = phase === "success" && order !== null;

  return (
    <FeedbackPopup phase={phase} labelledBy="popup-title">
      {success ? (
        <>
          <h2 id="popup-title" className="popup-title">
            Success !
          </h2>
          <p className="popup-body">
            Order <strong className="popup-code">{order.code}</strong>
            <br />
            Total <strong className="popup-total">${money(order.total)}</strong>
          </p>
          <button type="button" className="popup-btn" onClick={onGoBack}>
            Go Back
          </button>
        </>
      ) : (
        <>
          <h2 id="popup-title" className="popup-title">
            Order not placed
          </h2>
          <p className="popup-body" role="alert">
            {error || "Something went wrong. Please try again."}
          </p>
          <button type="button" className="popup-btn" onClick={onClose}>
            Back to cart
          </button>
        </>
      )}
    </FeedbackPopup>
  );
}
