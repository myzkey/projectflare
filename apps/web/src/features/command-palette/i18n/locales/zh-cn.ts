import type { LocaleTranslation } from "@/shared/i18n";
import type { commandPaletteJa } from "../ja";

export default {
  label: "搜索或跳转",
  placeholder: "搜索项目、任务和页面",
  empty: "没有匹配的结果",
  pages: "页面",
  projects: "项目",
  tasks: "任务",
  myTasks: "我的任务",
  roadmap: "路线图",
  inbox: "通知",
  settings: "组织设置",
  account: "个人设置",
  newTask: "新建任务",
} satisfies LocaleTranslation<typeof commandPaletteJa, "zh-CN">;
