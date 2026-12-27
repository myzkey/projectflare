import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  columns: "Egoerak",
  move: "Eraman hona",
  moveTask: "Eraman {{title}}",
  close: "Itxi",
} satisfies LocaleTranslation<typeof taskBoardJa, "eu">;
