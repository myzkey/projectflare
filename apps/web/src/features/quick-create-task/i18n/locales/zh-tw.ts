import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "快速新增",
  taskTitle: "任務標題",
  project: "專案",
  details: "負責人和截止日期",
  keepOpen: "繼續新增",
  create: "新增",
  openForm: "在完整表單中開啟",
  created: "已建立 {{key}}",
  noProject: "沒有可以新增任務的專案。",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "zh-TW">;
