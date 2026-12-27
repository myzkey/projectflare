import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  columns: "Statusy",
  move: "Przenieś do",
  moveTask: "Przenieś {{title}}",
  close: "Zamknij",
} satisfies LocaleTranslation<typeof taskBoardJa, "pl">;
