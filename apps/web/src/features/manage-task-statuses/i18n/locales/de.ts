import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "Status",
  name: "Statusname",
  color: "Statusfarbe",
  new: "Neuer Status",
  done: "Erledigt",
  review: "Review",
  help: "Die Spalten des Boards und die Zustände von Aufgaben, von links nach rechts in dieser Reihenfolge. Aufgaben in einem als erledigt markierten Status zählen im Fortschritt als erledigt und werden beim Filter „Offen“ und bei überfälligen Aufgaben nicht berücksichtigt. Aufgaben in einem als Review markierten Status zeigt der Filter „Review“.",
  drag: "Ziehen, um {{name}} neu anzuordnen",
  moveUp: "{{name}} nach oben",
  moveDown: "{{name}} nach unten",
  add: "Status hinzufügen",
  errors: {
    nameTaken: "Ein anderer Status hat diesen Namen. Wählen Sie einen anderen.",
    failed: "Der Status konnte nicht gespeichert werden. Bitte versuchen Sie es noch einmal.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "de">;
