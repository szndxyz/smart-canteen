import { useEffect, useState, type ReactNode } from "react";
import { DashRing } from "./DashRing";

export type PopupPhase = "loading" | "success" | "error";

/** How long the ring takes to turn into the tick / X. Keep in sync with the SVG animate below. */
export const POPUP_MORPH_MS = 480;
const REVEAL_DELAY_MS = POPUP_MORPH_MS + 40;

// Every shape is one open path (M + 4 C) so the ring can morph smoothly into
// the tick (success) or the X (failure).
const RING_PATH =
  "M12 2.5C17.2467 2.5 21.5 6.7533 21.5 12C21.5 17.2467 17.2467 21.5 12 21.5C6.7533 21.5 2.5 17.2467 2.5 12C2.5 6.7533 6.7533 2.5 12 2.5";
const TICK_PATH =
  "M5.8 12.6C6.5167 13.3167 7.2333 14.0333 7.95 14.75C8.6667 15.4667 9.3833 16.1833 10.1 16.9C11.45 15.5167 12.8 14.1333 14.15 12.75C15.5 11.3667 16.85 9.9833 18.2 8.6";
// The X is drawn as one stroke: down-right, back to the centre, up-right, then
// down-left through the centre again. It reads as a clean X.
const CROSS_PATH =
  "M6.8 6.8C10.2667 10.2667 13.7333 13.7333 17.2 17.2C15.4667 15.4667 13.7333 13.7333 12 12C13.7333 10.2667 15.4667 8.5333 17.2 6.8C13.7333 10.2667 10.2667 13.7333 6.8 17.2";

/** The ring shape that morphs into a tick (ok = true) or an X (ok = false). */
export function MorphMark({ ok }: { ok: boolean }) {
  const target = ok ? TICK_PATH : CROSS_PATH;
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      <path d={RING_PATH} fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <animate
          attributeName="d"
          values={`${RING_PATH};${target}`}
          dur={`${POPUP_MORPH_MS}ms`}
          begin="0s"
          fill="freeze"
          calcMode="spline"
          keyTimes="0;1"
          keySplines="0.4 0 0.2 1"
        />
      </path>
    </svg>
  );
}

/** True only after the ring → tick/X transform has finished. */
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
 * Dialog card with the DashRing loading animation. On success the ring morphs
 * into a tick, on failure into an X. Text and buttons (children) are shown
 * only after the transform has finished.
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
          {loading ? <DashRing className="popup-ring" /> : <MorphMark ok={phase === "success"} />}
        </div>
        {loading && (
          <span className="sr-only" role="status">
            Loading…
          </span>
        )}
        {!loading && revealed && <div className="popup-reveal">{children}</div>}
      </div>
    </div>
  );
}
