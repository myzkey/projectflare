import type { LocaleTranslation } from "@/shared/i18n";
import type { announcementsJa } from "../ja";

export default {
  help: "這裡會收到組織管理員發布的公告，以及 ProjectFlare 的更新資訊。",
  list: "公告清單",
  empty: "尚無公告。",
  unread: "未讀",
  justNow: "剛剛",
  markRead: "標示為已讀",
  markAllRead: "全部標示為已讀",
  releaseTitle: "ProjectFlare 已更新至 {{tag}}",
  releaseAvailableTitle: "ProjectFlare {{tag}} 已發布",
  releaseAvailableHelp: "可在組織設定的「系統」中更新。",
  openUpdates: "開啟更新頁面",
  releaseNotes: "版本資訊",
  system: "ProjectFlare",
  compose: "撰寫公告",
  composeTitle: "撰寫公告",
  composeHelp: "組織中的所有人都會在「公告」中收到。",
  title: "標題",
  titlePlaceholder: "例如：12/28 晚上進行維護",
  body: "內文（選填）",
  post: "發布",
  cancel: "取消",
  delete: "刪除",
  deleteConfirm: "要刪除此公告嗎？",
  failed: "無法儲存：{{message}}",
} satisfies LocaleTranslation<typeof announcementsJa, "zh-TW">;
