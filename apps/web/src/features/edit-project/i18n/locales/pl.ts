import type { LocaleTranslation } from "@/shared/i18n";
import type { editProjectJa } from "../ja";

export default {
  edit: "Ustawienia projektu",
  general: "Szczegóły",
  help: "Opis i okres są widoczne w sekcji O projekcie na stronie przeglądu.",
  icon: "Ikona",
  color: "Kolor",
  none: "Brak",
  colors: {
    blue: "Niebieski",
    teal: "Morski",
    violet: "Fioletowy",
    amber: "Bursztynowy",
    rose: "Różowy",
    green: "Zielony",
  },
  otherIcon: "Inne emoji",
  otherIconHelp: "Wpisz lub wklej jedno emoji, którego nie ma na liście.",
  iconRule: "Wybierz jedno emoji jako ikonę.",
  key: "Klucz",
  keyHelp:
    "Początek identyfikatorów zadań ({{example}}): 2–6 liter lub cyfr, zaczynając od litery, unikalny w organizacji.",
  keyChangeWarning:
    "Nowy klucz zmienia identyfikator każdego zadania w tym projekcie na {{key}}-1 itd. Linki i notatki ze starymi identyfikatorami przestaną je odnajdywać.",
  keyRule: "Użyj 2–6 liter lub cyfr, zaczynając od litery.",
  keyTaken: "Ten klucz jest używany przez inny projekt.",
  failed: "Nie udało się zapisać: {{message}}",
  periodRule: "Data zakończenia musi być taka sama jak data rozpoczęcia lub późniejsza.",
  saved: "Zaktualizowano projekt.",
  adminsOnly: "Projekt mogą edytować tylko jego administratorzy.",
} satisfies LocaleTranslation<typeof editProjectJa, "pl">;
