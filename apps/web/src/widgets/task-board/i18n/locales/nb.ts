import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "Flytt til",
  moveTask: "Flytt {{title}}",
  close: "Lukk",
  showMore: "Vis flere ({{remaining}} igjen)",
} satisfies LocaleTranslation<typeof taskBoardJa, "nb">;
