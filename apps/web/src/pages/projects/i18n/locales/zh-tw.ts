import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "路線圖",
  roadmapDescription: "{{count}} 個專案的期間和里程碑",
  all: "所有專案",
  open: "{{count}} 個未完成",
  behind: "有延遲",
  onTrack: "進展順利",
  arrange: "調整順序",
  doneArranging: "完成",
  moveUp: "上移",
  moveDown: "下移",
  resetOrder: "還原預設順序",
  empty: "尚無專案。",
} satisfies LocaleTranslation<typeof projectsPageJa, "zh-TW">;
