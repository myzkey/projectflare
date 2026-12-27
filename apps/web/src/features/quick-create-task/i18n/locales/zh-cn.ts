import type { LocaleTranslation } from "@/shared/i18n";
import type { quickCreateTaskJa } from "../ja";

export default {
  title: "快速创建",
  taskTitle: "任务标题",
  project: "项目",
  details: "负责人和截止日期",
  keepOpen: "继续创建",
  create: "创建",
  openForm: "在完整表单中打开",
  created: "已创建 {{key}}",
  noProject: "没有可以创建任务的项目。",
} satisfies LocaleTranslation<typeof quickCreateTaskJa, "zh-CN">;
