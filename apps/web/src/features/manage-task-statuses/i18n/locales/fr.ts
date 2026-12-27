import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "Statuts",
  count: "{{count}} statuts",
  name: "Nom du statut",
  color: "Couleur du statut",
  new: "Nouveau statut",
  done: "Terminé",
} satisfies LocaleTranslation<typeof taskStatusesJa, "fr">;
