import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "路线图",
  roadmapDescription: "{{count}} 个项目的起止日期和里程碑",
  all: "所有项目",
  open: "{{count}} 个未完成",
  behind: "有延迟",
  onTrack: "进展顺利",
  arrange: "调整顺序",
  doneArranging: "完成",
  moveUp: "上移",
  moveDown: "下移",
  resetOrder: "恢复默认顺序",
  empty: "暂无项目。",
} satisfies LocaleTranslation<typeof projectsPageJa, "zh-CN">;
