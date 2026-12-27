import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  leave: "Verlassen",
  leaveConfirm: "{{name}} verlassen? Du kannst die Projekte erst wieder öffnen, wenn dich jemand erneut einlädt.",
  leaveLastOwner: "Du bist der einzige Eigentümer der Organisation. Mache zuerst jemand anderen zum Eigentümer.",
} satisfies LocaleTranslation<typeof accountJa, "de">;
