import type { LocaleTranslation } from "@/shared/i18n";
import type { exportProjectJa } from "../ja";

export default {
  title: "Export",
  description:
    "Die Daten dieses Projekts als ZIP herunterladen: Aufgaben (CSV und JSON), Kommentare, Verlauf, das Wiki (Markdown), Mitglieder und Einstellungen.",
  withFiles: "Anhänge einschließen",
  download: "ZIP herunterladen",
  working: "Wird exportiert…",
  progress: "{{kind}} {{done}} / {{total}}",
  done: "{{name}} heruntergeladen",
  failed: "Das Projekt konnte nicht exportiert werden",
} satisfies LocaleTranslation<typeof exportProjectJa, "de">;
