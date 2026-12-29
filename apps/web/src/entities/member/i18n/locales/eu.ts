import type { LocaleTranslation } from "@/shared/i18n";
import type { memberJa } from "../ja";

export default {
  unassigned: "Esleitu gabe",
  workspaceRole: {
    owner: "Jabea",
    admin: "Administratzailea",
    member: "Kidea",
  },
  projectRole: {
    admin: "Administratzailea",
    editor: "Editorea",
    viewer: "Ikuslea",
  },
  projectRoleHelp: {
    admin: "Proiektuaren ezarpenak, kideak, egoerak eta integrazioak kudeatzen ditu, eta esportatu egiten du.",
    editor: "Zereginak, iruzkinak eta wikiko orriak sortu eta editatzen ditu.",
    viewer: "Ikusi bakarrik egin dezake.",
  },
  you: "Zu",
  role: "Rola",
  projectRoleLabel: "Rola proiektuan",
  remove: "Kendu",
  error: {
    forbidden: "Ez duzu horretarako baimenik.",
    owner_required: "Jabeek bakarrik gehitu edo alda ditzakete jabeak.",
    last_owner: "Erakundeak jabe bat behar du gutxienez.",
    already_member: "Pertsona hau erakundean dago jada.",
    invalid_email: "Idatzi baliozko helbide elektroniko bat.",
    invitation_email_mismatch: "Hasi saioa gonbidatutako helbide elektronikoarekin.",
    invitation_not_found: "Ez da gonbidapena aurkitu, edo iraungita dago.",
  },
  mention: {
    label: "Pertsonak",
    empty: "Ez dago bat datorren pertsonarik",
  },
} satisfies LocaleTranslation<typeof memberJa, "eu">;
