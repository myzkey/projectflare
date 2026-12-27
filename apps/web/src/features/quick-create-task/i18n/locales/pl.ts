import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "Szybkie dodawanie",
  taskTitle: "Tytuł zadania",
  project: "Projekt",
  details: "Osoba odpowiedzialna i termin",
  keepOpen: "Dodaj kolejne",
  create: "Dodaj",
  openForm: "Otwórz pełny formularz",
  created: "Utworzono {{key}}",
  noProject: "Nie ma projektu, do którego możesz dodawać zadania.",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "pl">;
