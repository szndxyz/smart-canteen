import { useEffect, useState } from "react";
import { DashRing } from "./DashRing";
import { MorphMark, usePopupReveal, type PopupPhase } from "./FeedbackPopup";

export type ToastKind = "success" | "error";

/** Short beat of the loading ring before it turns into the tick or the X. */
const TOAST_RING_MS = 280;

/** Small snackbar popup: ring → tick/X → then the text appears. */
export default function Toast({ kind, text }: { kind: ToastKind; text: string }) {
  const [phase, setPhase] = useState<PopupPhase>("loading");

  useEffect(() => {
    const timer = window.setTimeout(() => setPhase(kind), TOAST_RING_MS);
    return () => window.clearTimeout(timer);
  }, [kind]);

  const revealed = usePopupReveal(phase);

  return (
    <div className={`toast is-${kind}`} role="status" aria-live="polite">
      <span className="toast-check" aria-hidden="true">
        {phase === "loading" ? (
          <DashRing className="toast-ring" />
        ) : (
          <MorphMark ok={phase === "success"} />
        )}
      </span>
      {revealed && <span className="toast-text">{text}</span>}
    </div>
  );
}
