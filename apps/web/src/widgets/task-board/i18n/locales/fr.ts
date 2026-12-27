import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "Déplacer vers",
  moveTask: "Déplacer {{title}}",
  close: "Fermer",
  showMore: "Afficher plus ({{remaining}} restantes)",
} satisfies LocaleTranslation<typeof taskBoardJa, "fr">;
