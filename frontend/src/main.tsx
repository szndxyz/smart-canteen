import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import OrientationLock from "./components/OrientationLock";
import "./styles.css";
import "./extras.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <OrientationLock />
  </StrictMode>,
);
