import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  title: "里程碑",
  description: "项目要达成的节点，例如发布或评审。将任务放入里程碑后，可在概览和甘特图中查看进度。",
  empty: "暂无里程碑。请在下方添加。",
  name: "名称",
  due: "截止日期",
  tasks: "已完成 {{done}} / {{total}} 个任务",
  noTasks: "无任务",
  add: "添加里程碑",
  newName: "新里程碑（例如：Beta 版发布）",
  remove: "删除 {{name}}",
  removeConfirm: "再按一次即可删除。任务会保留，并变为无里程碑。",
  readOnly: "只有编辑者及以上的成员才能更改里程碑。",
  errors: {
    milestone_name_required: "请输入名称。",
    milestone_name_too_long: "名称不能超过 120 个字符。",
    milestone_name_taken: "已有同名的里程碑。",
    milestone_due_invalid: "截止日期格式不正确。",
    failed: "无法保存。",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "zh-CN">;
