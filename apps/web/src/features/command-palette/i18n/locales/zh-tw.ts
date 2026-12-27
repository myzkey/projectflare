import type { LocaleTranslation } from "@/shared/i18n";
import type { commandPaletteJa } from "../ja";

export default {
  label: "搜尋或跳至",
  placeholder: "搜尋專案、任務和頁面",
  empty: "沒有符合的結果",
  pages: "頁面",
  projects: "專案",
  tasks: "任務",
  myTasks: "我的任務",
  roadmap: "路線圖",
  inbox: "通知",
  settings: "組織設定",
  account: "個人設定",
  newTask: "新增任務",
} satisfies LocaleTranslation<typeof commandPaletteJa, "zh-TW">;
