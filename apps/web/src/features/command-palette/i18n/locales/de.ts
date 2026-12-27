import type { LocaleTranslation } from "@/shared/i18n";
import type { commandPaletteJa } from "../ja";

export default {
  label: "Suchen oder springen zu",
  placeholder: "Projekte, Aufgaben und Seiten suchen",
  empty: "Keine Treffer",
  pages: "Seiten",
  projects: "Projekte",
  tasks: "Aufgaben",
  myTasks: "Meine Aufgaben",
  roadmap: "Roadmap",
  inbox: "Posteingang",
  settings: "Organisationseinstellungen",
  account: "Konto",
  newTask: "Neue Aufgabe",
} satisfies LocaleTranslation<typeof commandPaletteJa, "de">;
