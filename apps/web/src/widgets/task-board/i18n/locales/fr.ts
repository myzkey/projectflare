import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  columns: "Statuts",
  move: "Déplacer vers",
  moveTask: "Déplacer {{title}}",
  close: "Fermer",
} satisfies LocaleTranslation<typeof taskBoardJa, "fr">;
