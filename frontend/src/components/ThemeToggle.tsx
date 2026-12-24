// Light / dark switch — the Figma sun and moon icons (gear-b = sun, gear-a = moon)
// rendered as a two-slot pill, pinned top-right on every screen by App.
export type Theme = "light" | "dark";

type Props = {
  theme: Theme;
  onToggle: () => void;
};

export default function ThemeToggle({ theme, onToggle }: Props) {
  const dark = theme === "dark";
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={onToggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      aria-pressed={dark}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      <span className={"theme-slot" + (dark ? "" : " is-active")} aria-hidden="true">
        <span className="theme-icon theme-sun" />
      </span>
      <span className={"theme-slot" + (dark ? " is-active" : "")} aria-hidden="true">
        <span className="theme-icon theme-moon" />
      </span>
    </button>
  );
}
