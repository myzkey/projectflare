import type { LocaleTranslation } from "@/shared/i18n";
import type { inviteMemberJa } from "../ja";

export default {
  open: "Gonbidatu kidea",
  title: "Gonbidatu erakundera",
  project: "Sartzeko proiektua (aukerakoa)",
  noProject: "Bat ere ez (erakundea bakarrik)",
  email: "Gonbidatzeko helbide elektronikoa",
  send: "Bidali gonbidapena",
  sent: "Gonbidapena bidali zaio honi: {{email}}.",
  added: "{{email}} proiektura gehitu da.",
  notSent: "Ez da mezurik bidali. Bidali esteka hau honi: {{email}} ({{date}} arte balio du).",
  link: "Gonbidapen-esteka",
  copy: "Kopiatu",
  copied: "Gonbidapen-esteka kopiatu da.",
  hint: "Gonbidatuak helbide elektroniko honekin saioa hasten dutenean sartzen dira. Zure Cloudflare Access gidalerroak helbide horri (edo bere domeinuari) saioa hasten utzi behar dio lehenik.",
  accessGuide: "Nola baimendu Access-en",
} satisfies LocaleTranslation<typeof inviteMemberJa, "eu">;
