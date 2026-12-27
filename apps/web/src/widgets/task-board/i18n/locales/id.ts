import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "Pindahkan ke",
  moveTask: "Pindahkan {{title}}",
  close: "Tutup",
} satisfies LocaleTranslation<typeof taskBoardJa, "id">;
