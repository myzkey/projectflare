import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "상태 이동",
  moveTask: "상태 이동: {{title}}",
  close: "닫기",
  showMore: "더 보기 ({{remaining}}개 남음)",
} satisfies LocaleTranslation<typeof taskBoardJa, "ko">;
