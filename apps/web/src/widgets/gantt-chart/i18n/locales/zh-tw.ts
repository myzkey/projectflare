import type { LocaleTranslation } from "@/shared/i18n";
import type { ganttJa } from "../ja";

export default {
  title: "甘特圖",
  scale: {
    label: "顯示單位",
    day: "日",
    week: "週",
    month: "月",
  },
  today: "今天",
  fitAll: "顯示完整期間",
  fitAllHint: "切換到能顯示所有已排程任務的單位",
  showToday: "跳至今天",
  showUndated: "一併顯示未排程任務",
  undated: "未排程",
  empty: "尚無已設定日期的任務。設定開始日期或截止日期後即會顯示。",
  datedCount: "{{total}} 個中有 {{dated}} 個已排程",
  dragHint: "拖曳橫條可移動日期，拖曳兩端可變更開始日期或截止日期。",
  dependencies: "相依關係",
  columns: {
    task: "任務",
    start: "開始",
    due: "截止",
  },
  legend: "圖例",
  weekend: "週末",
  previous: "較早的日期",
  next: "較晚的日期",
  landscape: "橫向顯示可檢視更多日期",
} satisfies LocaleTranslation<typeof ganttJa, "zh-TW">;
