import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: "选择“{{title}}”",
  selectAll: "选择所有显示的任务",
  bar: "批量更改所选任务",
  selected: "已选择 {{count}} 个",
  clear: "取消选择",
  status: "状态",
  priority: "优先级",
  assignee: "负责人",
  due: "截止日期",
  choose: "更改…",
  updated: "已更新 {{count}} 个任务",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "zh-CN">;
