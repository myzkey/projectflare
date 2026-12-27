import type { LocaleTranslation } from "@/shared/i18n";
import type { projectMembersJa } from "../ja";

export default {
  title: "Projektmitglieder",
  help: "Die Eigentümer und Admins der Organisation sind Admins aller Projekte.",
  workspaceAdmin: "Organisation: {{role}}",
  add: "Mitglieder hinzufügen",
  notInOrganization:
    "Personen, die noch nicht in der Organisation sind, können hinzugefügt werden, sobald sie in die Organisation eingeladen wurden.",
  askAdmin:
    "Um jemanden hinzuzufügen, der noch nicht in der Organisation ist, bitten Sie einen Admin der Organisation, diese Person einzuladen.",
  inviteToOrganization: "In die Organisation einladen",
  person: "Hinzuzufügende Person",
  addButton: "Hinzufügen",
  noOneToAdd: "Alle in der Organisation sind bereits in diesem Projekt.",
  added: "{{name}} wurde hinzugefügt.",
  removeConfirm: "{{name}} aus diesem Projekt entfernen?",
  removeHint: "{{name}} aus diesem Projekt entfernen (bleibt in der Organisation)",
  removed: "{{name}} wurde aus dem Projekt entfernt.",
  roles: "Was jede Rolle darf",
} satisfies LocaleTranslation<typeof projectMembersJa, "de">;
