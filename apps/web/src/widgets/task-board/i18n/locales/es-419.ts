import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  columns: "Estados",
  move: "Mover a",
  moveTask: "Mover {{title}}",
  close: "Cerrar",
} satisfies LocaleTranslation<typeof taskBoardJa, "es-419">;
