import type { LocaleTranslation } from "@/shared/i18n";
import type { ganttJa } from "../ja";

export default {
  title: "甘特图",
  scale: {
    label: "显示单位",
    day: "日",
    week: "周",
    month: "月",
  },
  today: "今天",
  fitAll: "显示完整时间范围",
  fitAllHint: "切换到能显示所有已排期任务的单位",
  showToday: "跳到今天",
  showUndated: "同时显示未排期任务",
  undated: "未排期",
  empty: "暂无已设置日期的任务。设置开始日期或截止日期后即会显示。",
  datedCount: "{{total}} 个中 {{dated}} 个已排期",
  dragHint: "拖动横条可移动日期，拖动两端可更改开始日期或截止日期。",
  dependencies: "依赖",
  columns: {
    task: "任务",
    start: "开始",
    due: "截止",
  },
  legend: "图例",
  weekend: "周末",
  previous: "更早的日期",
  next: "更晚的日期",
  landscape: "横屏显示可查看更多日期",
} satisfies LocaleTranslation<typeof ganttJa, "zh-CN">;
