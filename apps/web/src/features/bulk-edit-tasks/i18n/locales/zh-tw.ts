import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: "選取「{{title}}」",
  selectAll: "選取所有顯示的任務",
  bar: "批次變更所選任務",
  selected: "已選取 {{count}} 個",
  clear: "取消選取",
  status: "狀態",
  priority: "優先順序",
  assignee: "負責人",
  due: "截止日期",
  choose: "變更…",
  updated: "已更新 {{count}} 個任務",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "zh-TW">;
