import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "Flytt til",
  moveTask: "Flytt {{title}}",
  close: "Lukk",
} satisfies LocaleTranslation<typeof taskBoardJa, "nb">;
