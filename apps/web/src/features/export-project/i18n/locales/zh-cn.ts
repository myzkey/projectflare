import type { LocaleTranslation } from "@/shared/i18n";
import type { exportProjectJa } from "../ja";

export default {
  title: "导出",
  description: "将此项目的数据下载为 ZIP，包括任务（CSV 和 JSON）、评论、变更历史、Wiki（Markdown）、成员和设置。",
  withFiles: "包含附件",
  download: "下载 ZIP",
  working: "正在导出…",
  progress: "{{kind}}：{{done}} / {{total}}",
  done: "已下载 {{name}}",
  failed: "无法导出项目",
} satisfies LocaleTranslation<typeof exportProjectJa, "zh-CN">;
