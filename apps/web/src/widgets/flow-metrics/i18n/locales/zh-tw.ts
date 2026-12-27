import type { LocaleTranslation } from "@/shared/i18n";
import type { flowMetricsJa } from "../ja";

export default {
  title: "流程指標",
  period: "統計期間",
  lastDays: "{{count}} 天",
  completed: "完成數",
  completedHint: "期間內完成的任務",
  leadTime: "前置時間中位數",
  leadTimeHint: "從建立到完成",
  cycleTime: "週期時間中位數",
  cycleTimeHint: "從開始到完成",
  rework: "重工",
  reworkHint: "完成後被重新開啟的次數",
  timeInStatus: "各狀態停留時間（合計）",
  throughput: "每日完成數",
  throughputDay: "{{date}}：完成 {{count}} 個",
  noValue: "—",
  unknownStatus: "已刪除的狀態",
  empty: "此期間內沒有任務異動。指標依據任務狀態變更記錄統計（不包括開始記錄之前的變更）。",
  loading: "統計中…",
  duration: {
    minutes: "{{value}} 分鐘",
    hours: "{{value}} 小時",
    days: "{{value}} 天",
  },
} satisfies LocaleTranslation<typeof flowMetricsJa, "zh-TW">;
