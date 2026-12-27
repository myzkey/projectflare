import type { LocaleTranslation } from "@/shared/i18n";
import type { editTaskJa } from "../ja";

export default {
  newTask: "Neue Aufgabe",
  editTask: "Aufgabe bearbeiten",
  create: "Aufgabe hinzufügen",
  taskTitle: "Aufgabentitel",
  dueBeforeStart: "Das Fälligkeitsdatum muss am oder nach dem Startdatum liegen.",
  copySuffix: " (Kopie)",
  draftFound: "Es gibt nicht gespeicherte Eingaben vom {{date}}.",
  draftFoundConflict:
    "Es gibt nicht gespeicherte Eingaben vom {{date}}. Die Aufgabe wurde seitdem von jemand anderem geändert.",
  restoreDraft: "Eingaben wiederherstellen",
  discardDraft: "Verwerfen",
  template: "Vorlage",
  noTemplate: "Keine",
  replaceWithTemplate: "Ihre Eingaben durch die Werte der Vorlage ersetzen?",
  replace: "Ersetzen",
} satisfies LocaleTranslation<typeof editTaskJa, "de">;
