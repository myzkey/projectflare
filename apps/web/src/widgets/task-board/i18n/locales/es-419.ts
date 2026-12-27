import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "Mover a",
  moveTask: "Mover {{title}}",
  close: "Cerrar",
  showMore: "Mostrar más (quedan {{remaining}})",
} satisfies LocaleTranslation<typeof taskBoardJa, "es-419">;
