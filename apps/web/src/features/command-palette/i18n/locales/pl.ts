import type { LocaleTranslation } from "@/shared/i18n";
import type { commandPaletteJa } from "../ja";

export default {
  label: "Szukaj lub przejdź do",
  placeholder: "Szukaj projektów, zadań i stron",
  empty: "Brak wyników",
  pages: "Strony",
  projects: "Projekty",
  tasks: "Zadania",
  myTasks: "Moje zadania",
  roadmap: "Harmonogram",
  inbox: "Powiadomienia",
  settings: "Ustawienia organizacji",
  account: "Konto",
  newTask: "Nowe zadanie",
} satisfies LocaleTranslation<typeof commandPaletteJa, "pl">;
