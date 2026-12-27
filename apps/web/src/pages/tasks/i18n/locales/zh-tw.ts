import type { LocaleTranslation } from "@/shared/i18n";
import type { taskListJa } from "../ja";

export default {
  search: "搜尋任務",
  searchPlaceholder: "在此專案中搜尋",
  noMatches: "沒有符合條件的任務。",
  notSet: "未設定",
  unassigned: "未指派",
  previousMonth: "上個月",
  nextMonth: "下個月",
  previousWeek: "上一週",
  nextWeek: "下一週",
  today: "今天",
  calendarRange: "顯示範圍",
  month: "月",
  week: "週",
  moreTasks: "另外 {{count}} 個",
  openDay: "在清單中檢視 {{date}} 的任務（{{count}} 個）",
  noTasksOnDay: "這一天沒有任務。",
  noTasksThisMonth: "本月沒有截止或開始的任務。",
  noTasksThisWeek: "本週沒有截止或開始的任務。",
  undatedHidden: "未顯示 {{count}} 個既沒有截止日期也沒有開始日期的任務。",
} satisfies LocaleTranslation<typeof taskListJa, "zh-TW">;
