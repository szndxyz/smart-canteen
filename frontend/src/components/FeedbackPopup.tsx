import { useEffect, useState, type ReactNode } from "react";
import { SpinnerLoader } from "./ui/SpinnerLoader";

export type PopupPhase = "loading" | "success" | "error";

/** How long the spinner finish takes to show its mark. Keep in sync with REVEAL_DELAY_MS. */
export const POPUP_MORPH_MS = 480;
const REVEAL_DELAY_MS = POPUP_MORPH_MS + 40;

/** True only after the ring → tick/X finish has completed. */
export function usePopupReveal(phase: PopupPhase): boolean {
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (phase === "loading") {
      setRevealed(false);
      return;
    }
    setRevealed(false);
    const timer = window.setTimeout(() => setRevealed(true), REVEAL_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  return revealed;
}

type Props = {
  phase: PopupPhase;
  labelledBy?: string;
  children?: ReactNode;
};

/**
 * Dialog card with the loader-set spinner. While loading the arc spins; on
 * success it closes into a ring and draws a tick, on failure it draws an X.
 * Text and buttons (children) are shown only after the finish has played.
 */
export default function FeedbackPopup({ phase, labelledBy, children }: Props) {
  const revealed = usePopupReveal(phase);
  const loading = phase === "loading";

  return (
    <div
      className="screen popup-overlay"
      role="dialog"
      aria-modal="true"
      aria-busy={loading}
      aria-labelledby={revealed ? labelledBy : undefined}
      aria-label={revealed ? undefined : "Please wait"}
    >
      <div className={`popup-card is-${phase}`}>
        <div className="popup-icon">
          <SpinnerLoader
            className="popup-spinner"
            label={loading ? "Loading…" : phase === "success" ? "Done" : "Failed"}
            done={!loading}
            finish={phase === "error" ? "cross" : "check"}
          />
        </div>
        {!loading && revealed && <div className="popup-reveal">{children}</div>}
      </div>
    </div>
  );
}
