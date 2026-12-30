import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { FloraCanvasApp } from "./components/road/FloraCanvasApp";
import { I18nProvider } from "./lib/i18n";

const useClassic =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("view") === "classic";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <I18nProvider>
      {useClassic ? <App /> : <FloraCanvasApp />}
    </I18nProvider>
  </StrictMode>,
);
