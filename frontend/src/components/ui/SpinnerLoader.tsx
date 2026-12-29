// Spinner from the @xevrion "Loader set" (https://21st.dev/@xevrion/components/xevrion-loader-set),
// adapted to this project: no Tailwind or shadcn, plain CSS in SpinnerLoader.css.
// The arc closes into a full ring, then a check (or a cross) draws itself inside it.
import { cn } from "../../helpers/classname-helper";
import "./SpinnerLoader.css";

type SpinnerLoaderProps = {
  label?: string;
  /** Replaces `label` and switches to the finish (ring closes, mark draws). */
  done?: boolean;
  /** Mark drawn inside the closed ring. */
  finish?: "check" | "cross";
  className?: string;
};

const CHECK_PATH = "m8.25 12.25 2.5 2.5 5-5.5";
const CROSS_PATH = "M8.5 8.5l7 7M15.5 8.5l-7 7";

export function SpinnerLoader({
  label = "Loading",
  done = false,
  finish = "check",
  className,
}: SpinnerLoaderProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className={cn("xv-loader", done && "is-done", className)}
    >
      <span className="sr-only">{label}</span>
      <svg
        viewBox="0 0 24 24"
        className={cn("xv-loader-svg xv-loader-spin", done && "is-done")}
        fill="none"
        stroke="currentColor"
        strokeWidth={2.5}
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" className="xv-loader-track" opacity={0.15} />
        {/* A quarter of the 56.5px circumference, rounded at both ends,
            growing to the whole of it. */}
        <circle
          cx="12"
          cy="12"
          r="9"
          strokeLinecap="round"
          strokeDasharray={done ? "56.5 56.5" : "14 56.5"}
          className="xv-loader-arc"
        />
      </svg>
      <svg
        viewBox="0 0 24 24"
        className="xv-loader-svg"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.25}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path
          d={finish === "cross" ? CROSS_PATH : CHECK_PATH}
          pathLength={1}
          strokeDasharray="1 1"
          strokeDashoffset={done ? 0 : 1}
          className="xv-loader-tick"
        />
      </svg>
    </div>
  );
}

export default SpinnerLoader;
