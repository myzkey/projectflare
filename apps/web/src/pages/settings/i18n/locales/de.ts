import type { LocaleTranslation } from "@/shared/i18n";
import type { settingsJa } from "../ja";

export default {
  tabs: {
    general: "Allgemein",
    members: "Mitglieder",
    invitations: "Einladungen",
    system: "System",
    emoji: "Stempel",
  },
  general: "Organisation",
  name: "Name der Organisation",
  saved: "Organisation gespeichert.",
  members: "Mitglieder der Organisation",
  membersHelp:
    "Eigentümer und Admins verwalten alle Projekte. Mitglieder sehen nur die Projekte, denen sie unter „Mitglieder“ eines Projekts hinzugefügt wurden.",
  removeConfirm: "{{name}} aus der Organisation entfernen? Die Person verlässt auch alle Projekte.",
  removed: "{{name}} wurde aus der Organisation entfernt.",
  invitations: "Offene Einladungen",
  noInvitations: "Keine offenen Einladungen.",
  invitedBy: "Eingeladen von {{name}}",
  expires: "Gültig bis {{date}}",
  project: "Projekt: {{name}} ({{role}})",
  resend: "Erneut senden",
  resent: "Einladung erneut gesendet.",
  resentLink: "Es wurde keine E-Mail gesendet. Ein neuer Link wurde kopiert.",
  revoke: "Widerrufen",
  revoked: "Einladung widerrufen.",
  readOnly: "Nur Eigentümer und Admins können die Einstellungen der Organisation ändern.",
} satisfies LocaleTranslation<typeof settingsJa, "de">;
