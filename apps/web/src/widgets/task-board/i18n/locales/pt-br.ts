import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  columns: "Status",
  move: "Mover para",
  moveTask: "Mover {{title}}",
  close: "Fechar",
} satisfies LocaleTranslation<typeof taskBoardJa, "pt-BR">;
