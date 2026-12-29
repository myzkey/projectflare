import type { LocaleTranslation } from "@/shared/i18n";
import type { settingsJa } from "../ja";

export default {
  tabs: {
    general: "一般",
    members: "成員",
    invitations: "邀請中",
    system: "系統",
    emoji: "自訂表情",
  },
  general: "組織資訊",
  name: "組織名稱",
  saved: "已儲存組織資訊。",
  members: "組織成員",
  membersHelp: "擁有者和管理員可以管理所有專案。成員只能檢視在專案的「成員」中被新增的專案。",
  removeConfirm: "要將 {{name}} 從組織中移除嗎？此人也會從所有專案中移除。",
  removed: "已將 {{name}} 從組織中移除。",
  invitations: "待接受的邀請",
  noInvitations: "沒有待接受的邀請。",
  invitedBy: "由 {{name}} 邀請",
  expires: "有效期限至 {{date}}",
  project: "專案：{{name}}（{{role}}）",
  resend: "重新傳送",
  resent: "已重新傳送邀請。",
  resentLink: "未寄出電子郵件。已複製新的連結。",
  revoke: "撤銷",
  revoked: "已撤銷邀請。",
  readOnly: "只有擁有者和管理員才能變更組織設定。",
} satisfies LocaleTranslation<typeof settingsJa, "zh-TW">;
