import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "Kategorien",
  description:
    "Arten von Arbeit, etwa Design, Umsetzung oder Dokumentation. Im Formular und in den Details einer Aufgabe wird eine davon gewählt.",
  empty: "Noch keine Kategorien. Fügen Sie unten eine hinzu.",
  name: "Name",
  color: "Farbe",
  tasks: "{{count}} Aufgaben",
  tasks_one: "{{count}} Aufgabe",
  noTasks: "Keine Aufgaben",
  add: "Kategorie hinzufügen",
  newName: "Neue Kategorie (z. B. Design)",
  remove: "{{name}} löschen",
  removeConfirm: "Zum Löschen erneut drücken. Die Aufgaben bleiben erhalten, ohne Kategorie.",
  readOnly: "Bearbeiter und Admins des Projekts können seine Kategorien ändern.",
  errors: {
    category_name_required: "Geben Sie einen Namen ein.",
    category_name_too_long: "Verwenden Sie höchstens 60 Zeichen.",
    category_name_taken: "Eine andere Kategorie hat diesen Namen.",
    category_color_invalid: "Die Farbe ist ungültig.",
    failed: "Speichern nicht möglich.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "de">;
