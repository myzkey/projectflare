import type { LocaleTranslation } from "@/shared/i18n";
import type { projectMembersJa } from "../ja";

export default {
  title: "Proiektuko kideak",
  help: "Erakundearen jabeak eta administratzaileak proiektu guztien administratzaileak dira.",
  workspaceAdmin: "Erakundeko rola: {{role}}",
  add: "Gehitu kideak",
  notInOrganization: "Oraindik erakundean ez daudenak erakundera gonbidatu ondoren gehi daitezke.",
  askAdmin: "Oraindik erakundean ez dagoen norbait gehitzeko, eskatu erakundeko administratzaile bati gonbidatzeko.",
  inviteToOrganization: "Gonbidatu erakundera",
  person: "Gehitzeko pertsona",
  addButton: "Gehitu",
  noOneToAdd: "Erakundeko guztiak proiektu honetan daude jada.",
  added: "{{name}} gehitu da.",
  removeConfirm: "{{name}} proiektu honetatik kendu?",
  removeHint: "Kendu {{name}} proiektu honetatik (erakundean jarraituko du)",
  removed: "{{name}} proiektutik kendu da.",
  roles: "Rol bakoitzak zer egin dezakeen",
} satisfies LocaleTranslation<typeof projectMembersJa, "eu">;
