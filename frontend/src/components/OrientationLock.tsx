import { useEffect } from "react";

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: "portrait") => Promise<void>;
};

export default function OrientationLock() {
  useEffect(() => {
    const ua = navigator.userAgent || "";
    const isPhone = /Android|iPhone|iPod|Mobile/i.test(ua);
    if (!isPhone) return;
    const lock = () => {
      try {
        const orientation = screen.orientation as LockableOrientation | undefined;
        if (orientation && typeof orientation.lock === "function") {
          void orientation.lock("portrait").catch(() => undefined);
        }
      } catch {
        /* lock denied; the upright frame still fits */
      }
    };
    lock();
    window.addEventListener("pointerdown", lock, { once: true });
    return () => window.removeEventListener("pointerdown", lock);
  }, []);
  return null;
}
