import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "Mover para",
  moveTask: "Mover {{title}}",
  close: "Fechar",
  showMore: "Mostrar mais (restam {{remaining}})",
} satisfies LocaleTranslation<typeof taskBoardJa, "pt-BR">;
