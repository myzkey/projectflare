import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "Verschieben nach",
  moveTask: "{{title}} verschieben",
  close: "Schließen",
} satisfies LocaleTranslation<typeof taskBoardJa, "de">;
