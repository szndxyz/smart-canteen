import { useEffect, useState } from "react";

type DeviceKind = "phone" | "tablet" | "desktop";
type TargetOrientation = "portrait" | "landscape";

// Orientation policy:
//   phone -> portrait
//   iPad / tablet -> landscape
//   PC / desktop -> landscape
// The Screen Orientation API can lock the display only in fullscreen or an
// installed app on some browsers, so this also shows a full-screen "rotate"
// screen whenever the device is held in the wrong orientation. On a PC the
// screen itself cannot be locked, so a taller-than-wide browser window shows
// the same landscape notice.
function detectDevice(): DeviceKind {
  const ua = navigator.userAgent || "";
  const touchPoints = navigator.maxTouchPoints || 0;

  // iPadOS 13+ reports a desktop Mac user agent but has touch points.
  const isIPad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && touchPoints > 1);
  if (isIPad) return "tablet";

  if (/Android/i.test(ua) && !/Mobile/i.test(ua)) return "tablet";
  if (/Android|iPhone|iPod|Mobile/i.test(ua)) return "phone";

  if (touchPoints > 0) {
    const shortSide = Math.min(window.screen.width || 0, window.screen.height || 0);
    if (shortSide >= 600) return "tablet";
    if (shortSide > 0) return "phone";
  }
  return "desktop";
}

function targetFor(device: DeviceKind): TargetOrientation {
  return device === "phone" ? "portrait" : "landscape";
}

type LockableOrientation = ScreenOrientation & {
  lock?: (orientation: TargetOrientation) => Promise<void>;
};

async function requestLock(target: TargetOrientation): Promise<void> {
  try {
    const orientation = screen.orientation as LockableOrientation | undefined;
    if (orientation && typeof orientation.lock === "function") {
      await orientation.lock(target);
    }
  } catch {
    // Not supported here, or not fullscreen / installed. The rotate notice
    // below still keeps the app in the right orientation.
  }
}

const COPY: Record<DeviceKind, { title: string; text: string }> = {
  phone: {
    title: "Turn your phone upright",
    text: "Smart Canteen uses portrait mode on phones. Rotate your phone to continue.",
  },
  tablet: {
    title: "Turn your iPad sideways",
    text: "Smart Canteen uses landscape mode on iPads and tablets. Rotate your device to continue.",
  },
  desktop: {
    title: "Use landscape mode",
    text: "Smart Canteen uses landscape mode on a computer. Make this window wider than it is tall.",
  },
};

function RotateIcon({ device }: { device: DeviceKind }) {
  const landscapeTarget = targetFor(device) === "landscape";
  return (
    <svg
      className={"rotate-lock-icon" + (landscapeTarget ? " is-landscape" : "")}
      viewBox="0 0 96 96"
      aria-hidden="true"
    >
      <rect x="31" y="12" width="34" height="60" rx="8" />
      <rect className="rotate-lock-screen" x="36" y="18" width="24" height="44" rx="3" />
      <circle className="rotate-lock-dot" cx="48" cy="66" r="2.4" />
      <path className="rotate-lock-arrow" d="M16 50a32 32 0 0 1 54-24" />
      <path className="rotate-lock-head" d="M71 16v12H59" />
    </svg>
  );
}

export default function OrientationLock() {
  const [device, setDevice] = useState<DeviceKind | null>(null);
  const [wrong, setWrong] = useState(false);

  useEffect(() => {
    const kind = detectDevice();
    const target = targetFor(kind);
    const root = document.documentElement;
    root.dataset.device = kind;
    root.dataset.orientationTarget = target;
    setDevice(kind);

    const apply = () => {
      const actual: TargetOrientation = window.matchMedia("(orientation: portrait)").matches
        ? "portrait"
        : "landscape";
      setWrong(actual !== target);
    };

    const lock = () => {
      void requestLock(target);
    };

    apply();
    lock();

    window.addEventListener("resize", apply);
    window.addEventListener("orientationchange", apply);
    document.addEventListener("fullscreenchange", lock);
    // Browsers only allow the orientation lock after a user gesture (and often
    // only in fullscreen), so try again on the first tap / key press.
    window.addEventListener("pointerdown", lock, { once: true });
    window.addEventListener("keydown", lock, { once: true });

    return () => {
      window.removeEventListener("resize", apply);
      window.removeEventListener("orientationchange", apply);
      document.removeEventListener("fullscreenchange", lock);
      window.removeEventListener("pointerdown", lock);
      window.removeEventListener("keydown", lock);
    };
  }, []);

  if (!device || !wrong) return null;

  const copy = COPY[device];
  return (
    <div className="rotate-lock" role="alertdialog" aria-modal="true" aria-labelledby="rotate-lock-title">
      <RotateIcon device={device} />
      <h1 id="rotate-lock-title">{copy.title}</h1>
      <p>{copy.text}</p>
    </div>
  );
}
