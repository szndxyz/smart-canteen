import type { ReactNode } from "react";

/** Props for the React Bits SwipeToast component (JavaScript source in SwipeToast.jsx). */
export interface SwipeToastProps {
  title?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  actionLabel?: ReactNode;
  onAction?: () => void;
  open?: boolean;
  onClose?: (reason: "timeout" | "swipe" | "action" | "close" | "escape" | "programmatic") => void;
  background?: string;
  color?: string;
  fuseColor?: string;
  width?: number;
  radius?: number;
  slideMs?: number;
  settleBounce?: number;
  swipeDistance?: number;
  duration?: number;
  fuse?: "bottom" | "top" | "none";
  pauseOnHover?: boolean;
  closeButton?: boolean;
  inline?: boolean;
  dismissible?: boolean;
  className?: string;
}

export default function SwipeToast(props: SwipeToastProps): ReactNode;
