import type { LocaleTranslation } from "@/shared/i18n";
import type { projectMembersJa } from "../ja";

export default {
  title: "Członkowie projektu",
  help: "Właściciele i administratorzy organizacji są administratorami wszystkich projektów.",
  workspaceAdmin: "{{role}} organizacji",
  add: "Dodaj członków",
  notInOrganization: "Osoby spoza organizacji można dodać po zaproszeniu ich do organizacji.",
  askAdmin: "Aby dodać osobę spoza organizacji, poproś administratora organizacji o jej zaproszenie.",
  inviteToOrganization: "Zaproś do organizacji",
  person: "Osoba do dodania",
  addButton: "Dodaj",
  noOneToAdd: "Wszyscy w organizacji są już w tym projekcie.",
  added: "Dodano {{name}}.",
  removeConfirm: "Usunąć {{name}} z tego projektu?",
  removeHint: "Usuń {{name}} z tego projektu (pozostanie w organizacji)",
  removed: "Usunięto {{name}} z projektu.",
  roles: "Co może każda rola",
} satisfies LocaleTranslation<typeof projectMembersJa, "pl">;
