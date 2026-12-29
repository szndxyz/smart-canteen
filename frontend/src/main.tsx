import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import OrientationLock from "./components/OrientationLock";
import "./styles.css";
import "./extras.css";

// Block shortcuts that open the page source or developer tools:
// Ctrl+U (Windows/Linux), Option+Cmd+U (Safari), F12, Ctrl/Cmd+Shift+I/J/C,
// Option+Cmd+I/J/C and Ctrl/Cmd+S (save page).
function blockSourceShortcuts(event: KeyboardEvent) {
  const key = event.key.toLowerCase();
  const mod = event.ctrlKey || event.metaKey;
  const blocked =
    (key === "u" && ((event.ctrlKey && !event.metaKey) || (event.metaKey && event.altKey))) ||
    key === "f12" ||
    (mod && event.shiftKey && (key === "i" || key === "j" || key === "c")) ||
    (event.metaKey && event.altKey && (key === "i" || key === "j" || key === "c")) ||
    (mod && key === "s");
  if (blocked) {
    event.preventDefault();
    event.stopPropagation();
  }
}

window.addEventListener("keydown", blockSourceShortcuts, true);
window.addEventListener("contextmenu", (event) => event.preventDefault());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <OrientationLock />
  </StrictMode>,
);
