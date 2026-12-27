import type { LocaleTranslation } from "@/shared/i18n";
import type { editTaskJa } from "../ja";

export default {
  newTask: "Nowe zadanie",
  editTask: "Edytuj zadanie",
  create: "Dodaj zadanie",
  taskTitle: "Tytuł zadania",
  dueBeforeStart: "Termin musi być taki sam jak data rozpoczęcia lub późniejszy.",
  copySuffix: " (kopia)",
  draftFound: "Masz niezapisane dane z {{date}}.",
  draftFoundConflict: "Masz niezapisane dane z {{date}}. Od tego czasu ktoś inny zmienił to zadanie.",
  restoreDraft: "Przywróć dane",
  discardDraft: "Odrzuć",
  template: "Szablon",
  noTemplate: "Brak",
  replaceWithTemplate: "Zastąpić wpisane dane wartościami z szablonu?",
  replace: "Zastąp",
} satisfies LocaleTranslation<typeof editTaskJa, "pl">;
