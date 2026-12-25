import SwipeToast from "./SwipeToast";

export type ToastKind = "success" | "error";

/**
 * App toast built on React Bits' SwipeToast.
 * Swipe down, press Escape, press the close cross, or let the fuse run out.
 * `onClose` fires after the exit animation; the caller removes the toast then.
 */
export default function Toast({
  kind,
  text,
  duration = 3200,
  onClose,
}: {
  kind: ToastKind;
  text: string;
  duration?: number;
  onClose?: (reason: string) => void;
}) {
  const isError = kind === "error";
  return (
    <SwipeToast
      open
      onClose={onClose}
      title={<span className="toast-text">{text}</span>}
      className={`toast is-${kind}`}
      background="#1c1c1e"
      color="#fafafa"
      fuseColor={isError ? "#ef2a39" : "#34c659"}
      width={356}
      radius={14}
      slideMs={400}
      settleBounce={0.2}
      swipeDistance={40}
      duration={duration}
      fuse="bottom"
      pauseOnHover
      closeButton
    />
  );
}
