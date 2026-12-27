import type { LocaleTranslation } from "@/shared/i18n";
import type { announcementsJa } from "../ja";

export default {
  help: "这里会收到组织管理员发布的公告以及 ProjectFlare 的更新信息。",
  list: "公告列表",
  empty: "暂无公告。",
  unread: "未读",
  justNow: "刚刚",
  markRead: "标为已读",
  markAllRead: "全部标为已读",
  releaseTitle: "ProjectFlare 已更新到 {{tag}}",
  releaseAvailableTitle: "ProjectFlare {{tag}} 已发布",
  releaseAvailableHelp: "可在组织设置的“系统”中更新。",
  openUpdates: "打开更新页面",
  releaseNotes: "发行说明",
  system: "ProjectFlare",
  compose: "撰写公告",
  composeTitle: "撰写公告",
  composeHelp: "组织中的所有人都会在“公告”中收到。",
  title: "标题",
  titlePlaceholder: "例如：12 月 28 日晚上进行维护",
  body: "正文（可选）",
  post: "发布",
  cancel: "取消",
  delete: "删除",
  deleteConfirm: "要删除此公告吗？",
  failed: "无法保存：{{message}}",
} satisfies LocaleTranslation<typeof announcementsJa, "zh-CN">;
