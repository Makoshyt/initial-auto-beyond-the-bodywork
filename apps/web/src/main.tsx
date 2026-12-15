// Self-hosted fonts (font-display: swap). Archivo with weight + width axes
// (wdth 62–125%) for condensed display type; JetBrains Mono 400/700 for data.
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/700.css";
import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import "./i18n/index.js";
import { routes } from "./routes.js";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Missing #root element in index.html");
}

const router = createBrowserRouter(routes);

createRoot(container).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
