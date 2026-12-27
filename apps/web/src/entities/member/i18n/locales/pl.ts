import type { LocaleTranslation } from "@/shared/i18n";
import type { memberJa } from "../ja";

export default {
  unassigned: "Nieprzypisane",
  workspaceRole: {
    owner: "Właściciel",
    admin: "Administrator",
    member: "Członek",
  },
  workspaceRoleHelp: {
    owner: "Zarządza wszystkim w organizacji, w tym jej właścicielami.",
    admin: "Zarządza ustawieniami organizacji, zaproszeniami i wszystkimi projektami.",
    member: "Widzi tylko projekty, do których należy.",
  },
  projectRole: {
    admin: "Administrator",
    editor: "Edytor",
    viewer: "Obserwator",
  },
  projectRoleHelp: {
    admin: "Zarządza ustawieniami projektu, członkami, statusami i integracjami oraz eksportuje projekt.",
    editor: "Tworzy i edytuje zadania, komentarze i strony wiki.",
    viewer: "Może tylko przeglądać.",
  },
  you: "Ty",
  role: "Rola",
  projectRoleLabel: "Rola w projekcie",
  remove: "Usuń",
  email: "E-mail",
  noName: "Bez nazwy",
  error: {
    forbidden: "Nie masz uprawnień, aby to zrobić.",
    owner_required: "Tylko właściciele mogą dodawać lub zmieniać właścicieli.",
    last_owner: "Organizacja potrzebuje co najmniej jednego właściciela.",
    already_member: "Ta osoba jest już w organizacji.",
    invalid_email: "Wpisz prawidłowy adres e-mail.",
    invitation_email_mismatch: "Zaloguj się adresem e-mail, na który wysłano zaproszenie.",
    invitation_not_found: "Nie znaleziono zaproszenia lub wygasło.",
  },
} satisfies LocaleTranslation<typeof memberJa, "pl">;
