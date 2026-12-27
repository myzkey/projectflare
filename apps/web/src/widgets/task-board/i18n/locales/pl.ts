import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "Przenieś do",
  moveTask: "Przenieś {{title}}",
  close: "Zamknij",
  showMore: "Pokaż więcej (pozostało: {{remaining}})",
} satisfies LocaleTranslation<typeof taskBoardJa, "pl">;
