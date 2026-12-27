import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  title: "Commentaires",
  count: "{{count}} commentaires",
  count_one: "{{count}} commentaire",
  count_many: "{{count}} commentaires",
  empty: "Aucun commentaire pour le moment.",
  showMore: "Afficher plus de commentaires",
  expand: "Lire la suite",
  collapse: "Afficher moins",
  write: "Écrire un commentaire",
  send: "Envoyer le commentaire",
  editComment: "Modifier le commentaire",
  edited: "modifié",
} satisfies LocaleTranslation<typeof commentJa, "fr">;
