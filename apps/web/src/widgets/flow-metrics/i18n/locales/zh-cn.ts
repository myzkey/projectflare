import type { LocaleTranslation } from "@/shared/i18n";
import type { flowMetricsJa } from "../ja";

export default {
  title: "流动指标",
  period: "统计周期",
  lastDays: "{{count}} 天",
  completed: "完成数",
  completedHint: "周期内完成的任务",
  leadTime: "交付周期中位数",
  leadTimeHint: "从创建到完成",
  cycleTime: "处理周期中位数",
  cycleTimeHint: "从开始到完成",
  rework: "返工",
  reworkHint: "完成后被重新打开的次数",
  timeInStatus: "各状态停留时间（合计）",
  throughput: "每日完成数",
  throughputDay: "{{date}}：完成 {{count}} 个",
  noValue: "—",
  unknownStatus: "已删除的状态",
  empty: "此周期内没有任务变动。指标根据任务状态变更历史统计（不包括开始记录历史之前的变更）。",
  loading: "正在统计…",
  duration: {
    minutes: "{{value}} 分钟",
    hours: "{{value}} 小时",
    days: "{{value}} 天",
  },
} satisfies LocaleTranslation<typeof flowMetricsJa, "zh-CN">;
