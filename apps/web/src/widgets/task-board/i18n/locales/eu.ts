import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "Eraman hona",
  moveTask: "Eraman {{title}}",
  close: "Itxi",
  showMore: "Erakutsi gehiago ({{remaining}} geratzen dira)",
} satisfies LocaleTranslation<typeof taskBoardJa, "eu">;
