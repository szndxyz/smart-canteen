import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import OrientationLock from "./components/OrientationLock";
import "./styles.css";
import "./extras.css";




function blockSourceShortcuts(event: KeyboardEvent) {
  const key = event.key.toLowerCase();
  const mod = event.ctrlKey || event.metaKey;
  const blocked =
    (mod && key === "u") ||
    key === "f12" ||
    (mod && event.shiftKey && (key === "i" || key === "j" || key === "c" || key === "k")) ||
    (event.metaKey && event.altKey && (key === "i" || key === "j" || key === "c" || key === "u")) ||
    (mod && (key === "s" || key === "p"));
  if (blocked) {
    event.preventDefault();
    event.stopPropagation();
  }
}

window.addEventListener("keydown", blockSourceShortcuts, true);
window.addEventListener("contextmenu", (event) => event.preventDefault());
window.addEventListener("dragstart", (event) => event.preventDefault());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <OrientationLock />
  </StrictMode>,
);
