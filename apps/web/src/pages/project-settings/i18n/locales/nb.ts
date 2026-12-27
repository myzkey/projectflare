import type { LocaleTranslation } from "@/shared/i18n";
import type { projectMembersJa } from "../ja";

export default {
  title: "Prosjektmedlemmer",
  help: "Organisasjonens eiere og administratorer er administratorer for alle prosjekter.",
  workspaceAdmin: "{{role}} i organisasjonen",
  add: "Legg til medlemmer",
  notInOrganization: "Personer som ikke er med i organisasjonen ennå, kan legges til når de er invitert til den.",
  askAdmin:
    "For å legge til noen som ikke er med i organisasjonen ennå, be en administrator i organisasjonen om å invitere dem.",
  inviteToOrganization: "Inviter til organisasjonen",
  person: "Person som skal legges til",
  addButton: "Legg til",
  noOneToAdd: "Alle i organisasjonen er allerede med i dette prosjektet.",
  added: "{{name}} ble lagt til.",
  removeConfirm: "Fjerne {{name}} fra dette prosjektet?",
  removeHint: "Fjern {{name}} fra dette prosjektet (vedkommende blir værende i organisasjonen)",
  removed: "{{name}} ble fjernet fra prosjektet.",
  roles: "Hva hver rolle kan gjøre",
} satisfies LocaleTranslation<typeof projectMembersJa, "nb">;
