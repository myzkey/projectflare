import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "路線圖",
  expandAll: "全部展開",
  collapseAll: "全部收合",
  projectCount: "{{count}} 個專案",
  noProjects: "沒有可顯示的專案。",
  truncated: "任務過多，部分任務未顯示。",
  unscheduled: "無期間",
  archivedCount: "已封存 {{count}} 個",
  columns: {
    project: "專案",
    state: "狀態",
    progress: "進度",
  },
  state: {
    done: "完成",
    late: "延遲",
    atRisk: "有風險",
    notStarted: "未開始",
    onTrack: "進展順利",
  },
  legend: {
    label: "圖例",
    progress: "進度",
    milestone: "里程碑",
  },
} satisfies LocaleTranslation<typeof roadmapJa, "zh-TW">;
