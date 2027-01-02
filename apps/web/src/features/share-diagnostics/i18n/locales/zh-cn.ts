import type { LocaleTranslation } from "@/shared/i18n";
import type { shareDiagnosticsJa } from "../ja";

export default {
  title: "诊断信息",
  help: "用于附在缺陷报告或咨询中的版本、就绪状态和后台任务数量。不会自动发送：请确认内容后复制，并自行分享。",
  notAvailable: "只有最先设置的组织的所有者和管理员可以查看诊断信息。",
  show: "查看诊断信息",
  refresh: "重新获取",
  preview: "将要复制的内容",
  review: "分享前请先确认内容。其中不包含姓名、邮箱地址、URL、令牌，也不包含任务或 Wiki 的内容。",
  copy: "复制诊断信息",
  copied: "已复制诊断信息。",
  loadFailed: "无法获取诊断信息。请重试。",
  report: "在 GitHub 上报告问题",
} satisfies LocaleTranslation<typeof shareDiagnosticsJa, "zh-CN">;
