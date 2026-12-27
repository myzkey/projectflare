import type { LocaleTranslation } from "@/shared/i18n";
import type { taskListJa } from "../ja";

export default {
  search: "搜索任务",
  searchPlaceholder: "在此项目中搜索",
  noMatches: "没有符合条件的任务。",
  notSet: "未设置",
  unassigned: "未分配",
  previousMonth: "上个月",
  nextMonth: "下个月",
  previousWeek: "上一周",
  nextWeek: "下一周",
  today: "今天",
  calendarRange: "显示范围",
  month: "月",
  week: "周",
  moreTasks: "另外 {{count}} 个",
  openDay: "在列表中查看 {{date}} 的任务（{{count}} 个）",
  noTasksOnDay: "这一天没有任务。",
  noTasksThisMonth: "本月没有截止或开始的任务。",
  noTasksThisWeek: "本周没有截止或开始的任务。",
  undatedHidden: "未显示 {{count}} 个既没有截止日期也没有开始日期的任务。",
} satisfies LocaleTranslation<typeof taskListJa, "zh-CN">;
