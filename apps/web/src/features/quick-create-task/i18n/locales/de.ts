import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "Schnell hinzufügen",
  taskTitle: "Aufgabentitel",
  project: "Projekt",
  details: "Zuständige Person und Fälligkeitsdatum",
  keepOpen: "Weitere hinzufügen",
  create: "Hinzufügen",
  openForm: "Vollständiges Formular öffnen",
  created: "{{key}} erstellt",
  noProject: "Es gibt kein Projekt, dem Sie Aufgaben hinzufügen können.",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "de">;
