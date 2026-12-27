import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  title: "Meilensteine",
  description:
    "Die Punkte, auf die das Projekt hinarbeitet, etwa ein Release oder ein Review. Ordnen Sie Aufgaben einem Meilenstein zu, um in der Übersicht und im Gantt-Diagramm zu sehen, wie weit er ist.",
  empty: "Noch keine Meilensteine. Fügen Sie unten einen hinzu.",
  name: "Name",
  due: "Fälligkeitsdatum",
  tasks: "{{done}} von {{total}} Aufgaben erledigt",
  noTasks: "Keine Aufgaben",
  add: "Meilenstein hinzufügen",
  newName: "Neuer Meilenstein (z. B. Beta-Release)",
  remove: "{{name}} löschen",
  removeConfirm: "Zum Löschen erneut drücken. Die Aufgaben bleiben erhalten, ohne Meilenstein.",
  readOnly: "Bearbeiter und Admins des Projekts können seine Meilensteine ändern.",
  errors: {
    milestone_name_required: "Geben Sie einen Namen ein.",
    milestone_name_too_long: "Verwenden Sie höchstens 120 Zeichen.",
    milestone_name_taken: "Ein anderer Meilenstein hat diesen Namen.",
    milestone_due_invalid: "Das Fälligkeitsdatum ist kein gültiges Datum.",
    failed: "Speichern nicht möglich.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "de">;
