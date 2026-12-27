import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: "„{{title}}“ auswählen",
  selectAll: "Alle angezeigten Aufgaben auswählen",
  bar: "Ausgewählte Aufgaben ändern",
  selected: "{{count}} ausgewählt",
  clear: "Auswahl aufheben",
  status: "Status",
  priority: "Priorität",
  assignee: "Zuständige Person",
  due: "Fälligkeitsdatum",
  choose: "Ändern…",
  updated: "{{count}} Aufgaben aktualisiert",
  updated_one: "{{count}} Aufgabe aktualisiert",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "de">;
