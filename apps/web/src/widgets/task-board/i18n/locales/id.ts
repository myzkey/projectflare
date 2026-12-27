import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "Pindahkan ke",
  moveTask: "Pindahkan {{title}}",
  close: "Tutup",
  showMore: "Tampilkan lainnya ({{remaining}} lagi)",
} satisfies LocaleTranslation<typeof taskBoardJa, "id">;
