import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "@/app/app";
import { detectInitialLocale } from "@/shared/i18n/locales";
import { ensureIntlSupport } from "@/shared/i18n/intl-support";
import { registerProjectFlareServiceWorker } from "@/shared/lib/pwa";
import "@projectflare/ui/styles.css";

const root = document.getElementById("root");

if (!root) {
  throw new Error("ProjectFlare root element is missing");
}

async function start() {
  // Wait before mounting date widgets: a saved locale must work on a cold load too.
  await ensureIntlSupport(detectInitialLocale());
  createRoot(root!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
  registerProjectFlareServiceWorker();
}

void start();
