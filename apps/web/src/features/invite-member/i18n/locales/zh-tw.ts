import type { LocaleTranslation } from "@/shared/i18n";
import type { inviteMemberJa } from "../ja";

export default {
  open: "邀請成員",
  title: "邀請成員加入組織",
  project: "要加入的專案（選填）",
  noProject: "無（僅邀請加入組織）",
  email: "要邀請的電子郵件地址",
  send: "傳送邀請",
  sent: "已將邀請信寄給 {{email}}。",
  added: "已將 {{email}} 新增至專案。",
  notSent: "未寄出電子郵件。請將以下連結傳給 {{email}}（有效期限至 {{date}}）。",
  link: "邀請連結",
  copy: "複製",
  copied: "已複製邀請連結。",
  hint: "受邀者使用此電子郵件地址登入即可加入。但必須先在 Cloudflare Access 政策中允許此地址或其網域登入。",
  accessGuide: "如何在 Access 中允許",
} satisfies LocaleTranslation<typeof inviteMemberJa, "zh-TW">;
