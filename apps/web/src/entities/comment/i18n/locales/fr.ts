import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  expand: "Lire la suite",
  collapse: "Afficher moins",
  write: "Écrire un commentaire",
  send: "Envoyer le commentaire",
  editComment: "Modifier le commentaire",
  edited: "modifié",
} satisfies LocaleTranslation<typeof commentJa, "fr">;
