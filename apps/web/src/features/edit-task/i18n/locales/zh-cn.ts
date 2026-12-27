import type { LocaleTranslation } from "@/shared/i18n";
import type { editTaskJa } from "../ja";

export default {
  newTask: "新建任务",
  editTask: "编辑任务",
  create: "添加任务",
  taskTitle: "任务标题",
  dueBeforeStart: "截止日期不能早于开始日期。",
  copySuffix: "（副本）",
  draftFound: "有 {{date}} 未保存的输入内容。",
  draftFoundConflict: "有 {{date}} 未保存的输入内容。此后任务已被其他人更改。",
  restoreDraft: "恢复输入",
  discardDraft: "丢弃",
  template: "模板",
  noTemplate: "不使用",
  replaceWithTemplate: "要用模板的值替换已输入的内容吗？",
  replace: "替换",
} satisfies LocaleTranslation<typeof editTaskJa, "zh-CN">;
