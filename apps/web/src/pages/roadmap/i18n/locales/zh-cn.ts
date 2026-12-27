import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "路线图",
  expandAll: "全部展开",
  collapseAll: "全部收起",
  projectCount: "{{count}} 个项目",
  noProjects: "没有可显示的项目。",
  truncated: "任务过多，部分任务未显示。",
  unscheduled: "未设置日期",
  archivedCount: "已归档 {{count}} 个",
  columns: {
    project: "项目",
    state: "状态",
    progress: "进度",
  },
  state: {
    done: "完成",
    late: "延迟",
    atRisk: "有风险",
    notStarted: "未开始",
    onTrack: "进展顺利",
  },
  legend: {
    label: "图例",
    progress: "进度",
    milestone: "里程碑",
  },
} satisfies LocaleTranslation<typeof roadmapJa, "zh-CN">;
