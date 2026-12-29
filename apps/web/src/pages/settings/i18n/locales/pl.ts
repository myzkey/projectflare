import type { LocaleTranslation } from "@/shared/i18n";
import type { settingsJa } from "../ja";

export default {
  tabs: {
    general: "Ogólne",
    members: "Członkowie",
    invitations: "Zaproszenia",
    system: "System",
    emoji: "Naklejki",
  },
  general: "Organizacja",
  name: "Nazwa organizacji",
  saved: "Zapisano organizację.",
  members: "Członkowie organizacji",
  membersHelp:
    "Właściciele i administratorzy zarządzają wszystkimi projektami. Członkowie widzą tylko projekty, do których dodano ich w sekcji Członkowie projektu.",
  removeConfirm: "Usunąć {{name}} z organizacji? Ta osoba opuści też wszystkie projekty.",
  removed: "Usunięto {{name}} z organizacji.",
  invitations: "Oczekujące zaproszenia",
  noInvitations: "Brak oczekujących zaproszeń.",
  invitedBy: "Zaprasza: {{name}}",
  expires: "Ważne do {{date}}",
  project: "Projekt: {{name}} ({{role}})",
  resend: "Wyślij ponownie",
  resent: "Ponownie wysłano zaproszenie.",
  resentLink: "Nie wysłano wiadomości e-mail. Skopiowano nowy link.",
  revoke: "Odwołaj",
  revoked: "Odwołano zaproszenie.",
  readOnly: "Ustawienia organizacji mogą zmieniać tylko właściciele i administratorzy.",
} satisfies LocaleTranslation<typeof settingsJa, "pl">;
