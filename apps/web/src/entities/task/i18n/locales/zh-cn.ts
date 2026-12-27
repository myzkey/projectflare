import type { LocaleTranslation } from "@/shared/i18n";
import type { taskJa } from "../ja";

export default {
  status: {
    todo: "待办",
    in_progress: "进行中",
    review: "评审",
    done: "完成",
    archived: "已归档",
  },
  priority: {
    low: "低",
    medium: "中",
    high: "高",
    urgent: "紧急",
  },
  filter: {
    open: "未完成",
    review: "评审",
    done: "完成",
    overdue: "逾期",
  },
  tasks: "任务",
  count: "{{count}} 个任务",
  field: {
    assignee: "负责人",
    category: "分类",
    milestone: "里程碑",
    parent: "父任务",
    tags: "标签",
    description: "描述",
  },
  noDescription: "无描述",
  empty: "无任务",
  noParent: "无父任务",
} satisfies LocaleTranslation<typeof taskJa, "zh-CN">;
