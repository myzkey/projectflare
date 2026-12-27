import type { LocaleTranslation } from "@/shared/i18n";
import type { projectJa } from "../ja";

export default {
  new: "Nowy projekt",
  details: "Szczegóły",
  name: "Nazwa projektu",
  slug: "URL",
  slugHelp: "Otwiera się pod adresem {{path}}.",
  slugRule: "Małe litery, cyfry i łączniki, do 50 znaków, bez łącznika na początku i na końcu.",
  slugTaken: "Ten URL jest już używany przez inny projekt.",
  description: "Opis",
  startsOn: "Data rozpoczęcia",
  dueOn: "Data zakończenia",
  members: "Członkowie",
  membersHelp: "Zostaniesz administratorem tego projektu. Wybierz, kto dołączy razem z Tobą, i nadaj role.",
  noOneElse: "W organizacji nie ma jeszcze nikogo innego. Możesz zaprosić osoby później.",
  workspaceRole: "{{role}} organizacji",
  adminEverywhere: "Administrator wszystkich projektów",
  notAdded: "Nie dodawaj",
  create: "Utwórz projekt",
  created: "Utworzono {{name}}.",
  adminsOnly: "Projekty mogą tworzyć tylko właściciele i administratorzy organizacji.",
} satisfies LocaleTranslation<typeof projectJa, "pl">;
