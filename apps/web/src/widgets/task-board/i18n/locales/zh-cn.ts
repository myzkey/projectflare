import type { LocaleTranslation } from "@/shared/i18n";
import type { taskBoardJa } from "../ja";

export default {
  move: "移动到",
  moveTask: "移动：{{title}}",
  close: "关闭",
  showMore: "显示更多（还有 {{remaining}} 项）",
} satisfies LocaleTranslation<typeof taskBoardJa, "zh-CN">;
