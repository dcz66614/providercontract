/**
 * P040 ProviderContract — UI entry point (T010). Loopback-only dev
 * server (see vite.config.ts); no remote assets.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import "./styles.css";

const rootElement = document.getElementById("root");
if (rootElement === null) {
  throw new Error("UI root element #root not found");
}
createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
