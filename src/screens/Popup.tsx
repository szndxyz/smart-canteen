type Props = {
  onGoBack: () => void;
};

// Figma "Pop up message" — frame 1:547.
export default function Popup({ onGoBack }: Props) {
  return (
    <div className="screen popup-overlay" role="dialog" aria-modal="true" aria-labelledby="popup-title">
      <div className="popup-card">
        <img className="popup-circle" src="/figma/success-circle.svg" alt="" />
        <img className="popup-check" src="/figma/check.svg" alt="" />
        <h2 id="popup-title" className="popup-title">
          Success !
        </h2>
        <p className="popup-body">
          Your payment was successful.
          <br />A receipt for this purchase has been sent to your email.
        </p>
        <button type="button" className="popup-btn" onClick={onGoBack}>
          Go Back
        </button>
      </div>
    </div>
  );
}
