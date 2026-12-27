import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  leave: "Quitter",
  leaveConfirm:
    "Quitter {{name}} ? Vous ne pourrez plus ouvrir ses projets tant que personne ne vous invite à nouveau.",
  leaveLastOwner: "Vous êtes le seul propriétaire de l'organisation. Nommez d'abord un autre propriétaire.",
} satisfies LocaleTranslation<typeof accountJa, "fr">;
