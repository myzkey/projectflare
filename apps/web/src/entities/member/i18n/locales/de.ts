import type { LocaleTranslation } from "@/shared/i18n";
import type { memberJa } from "../ja";

export default {
  unassigned: "Nicht zugewiesen",
  workspaceRole: {
    owner: "Eigentümer",
    admin: "Admin",
    member: "Mitglied",
  },
  workspaceRoleHelp: {
    owner: "Verwaltet alles in der Organisation, auch ihre Eigentümer.",
    admin: "Verwaltet die Einstellungen der Organisation, Einladungen und alle Projekte.",
    member: "Sieht nur die Projekte, denen er oder sie angehört.",
  },
  projectRole: {
    admin: "Admin",
    editor: "Bearbeiter",
    viewer: "Betrachter",
  },
  projectRoleHelp: {
    admin: "Verwaltet Einstellungen, Mitglieder, Status und Integrationen des Projekts und exportiert es.",
    editor: "Erstellt und bearbeitet Aufgaben, Kommentare und Wiki-Seiten.",
    viewer: "Kann Inhalte ansehen, aber nicht ändern.",
  },
  you: "Sie",
  role: "Rolle",
  projectRoleLabel: "Projektrolle",
  remove: "Entfernen",
  email: "E-Mail",
  noName: "Kein Name",
  error: {
    forbidden: "Sie haben keine Berechtigung dafür.",
    owner_required: "Nur Eigentümer können Eigentümer hinzufügen oder ändern.",
    last_owner: "Die Organisation braucht mindestens einen Eigentümer.",
    already_member: "Diese Person ist bereits in der Organisation.",
    invalid_email: "Geben Sie eine gültige E-Mail-Adresse ein.",
    invitation_email_mismatch: "Melden Sie sich mit der eingeladenen E-Mail-Adresse an.",
    invitation_not_found: "Die Einladung wurde nicht gefunden oder ist abgelaufen.",
  },
} satisfies LocaleTranslation<typeof memberJa, "de">;
