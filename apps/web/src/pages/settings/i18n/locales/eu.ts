import type { LocaleTranslation } from "@/shared/i18n";
import type { settingsJa } from "../ja";

export default {
  tabs: {
    general: "Orokorra",
    members: "Kideak",
    invitations: "Gonbidapenak",
    system: "Sistema",
    emoji: "Zigiluak",
  },
  general: "Erakundea",
  name: "Erakundearen izena",
  saved: "Erakundea gorde da.",
  members: "Erakundeko kideak",
  membersHelp:
    "Jabeek eta administratzaileek proiektu guztiak kudeatzen dituzte. Kideek proiektu baten Kideak atalean gehitu zaizkien proiektuak bakarrik ikusten dituzte.",
  removeConfirm: "{{name}} erakundetik kendu? Proiektu guztietatik ere aterako da.",
  removed: "{{name}} erakundetik kendu da.",
  invitations: "Zain dauden gonbidapenak",
  noInvitations: "Ez dago zain dagoen gonbidapenik.",
  invitedBy: "Gonbidatzailea: {{name}}",
  expires: "{{date}} arte balio du",
  project: "Proiektua: {{name}} ({{role}})",
  resend: "Bidali berriro",
  resent: "Gonbidapena berriro bidali da.",
  resentLink: "Ez da mezurik bidali. Esteka berri bat kopiatu da.",
  revoke: "Baliogabetu",
  revoked: "Gonbidapena baliogabetu da.",
  readOnly: "Jabeek eta administratzaileek bakarrik alda ditzakete erakundearen ezarpenak.",
} satisfies LocaleTranslation<typeof settingsJa, "eu">;
