import type { LocaleTranslation } from "@/shared/i18n";
import type { taskJa } from "../ja";

export default {
  status: {
    todo: "待辦",
    in_progress: "進行中",
    review: "審查",
    done: "完成",
    archived: "已封存",
  },
  priority: {
    low: "低",
    medium: "中",
    high: "高",
    urgent: "緊急",
  },
  filter: {
    open: "未完成",
    review: "審查",
    done: "完成",
    overdue: "逾期",
  },
  tasks: "任務",
  count: "{{count}} 個任務",
  field: {
    assignee: "負責人",
    category: "分類",
    milestone: "里程碑",
    parent: "父任務",
    tags: "標籤",
    description: "描述",
  },
  noDescription: "無描述",
  empty: "無任務",
  noParent: "沒有父任務",
} satisfies LocaleTranslation<typeof taskJa, "zh-TW">;
