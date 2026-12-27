import type { LocaleTranslation } from "@/shared/i18n";
import type { announcementsJa } from "../ja";

export default {
  help: "Ogłoszenia od administratorów organizacji i informacje o aktualizacjach ProjectFlare.",
  list: "Ogłoszenia",
  empty: "Brak ogłoszeń.",
  unread: "Nieprzeczytane",
  justNow: "Przed chwilą",
  markRead: "Oznacz jako przeczytane",
  markAllRead: "Oznacz wszystkie jako przeczytane",
  releaseTitle: "ProjectFlare zaktualizowano do {{tag}}",
  releaseAvailableTitle: "Dostępna jest wersja ProjectFlare {{tag}}",
  releaseAvailableHelp: "Zaktualizuj na karcie System w ustawieniach organizacji.",
  openUpdates: "Otwórz aktualizacje",
  releaseNotes: "Informacje o wydaniu",
  system: "ProjectFlare",
  compose: "Napisz ogłoszenie",
  composeTitle: "Napisz ogłoszenie",
  composeHelp: "Wszyscy w organizacji otrzymają je w sekcji Ogłoszenia.",
  title: "Tytuł",
  titlePlaceholder: "np. Prace serwisowe wieczorem 28 grudnia",
  body: "Szczegóły (opcjonalnie)",
  post: "Opublikuj",
  cancel: "Anuluj",
  delete: "Usuń",
  deleteConfirm: "Usunąć to ogłoszenie?",
  failed: "Nie udało się zapisać: {{message}}",
} satisfies LocaleTranslation<typeof announcementsJa, "pl">;
