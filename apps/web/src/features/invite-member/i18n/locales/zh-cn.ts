import type { LocaleTranslation } from "@/shared/i18n";
import type { inviteMemberJa } from "../ja";

export default {
  open: "邀请成员",
  title: "邀请成员加入组织",
  project: "要加入的项目（可选）",
  noProject: "无（仅邀请加入组织）",
  email: "要邀请的邮箱地址",
  send: "发送邀请",
  sent: "已向 {{email}} 发送邀请邮件。",
  added: "已将 {{email}} 添加到项目。",
  notSent: "未发送邮件。请将以下链接发送给 {{email}}（有效期至 {{date}}）。",
  link: "邀请链接",
  copy: "复制",
  copied: "已复制邀请链接。",
  hint: "受邀者使用此邮箱地址登录即可加入。但需要先在 Cloudflare Access 策略中允许此地址或其域名登录。",
  accessGuide: "如何在 Access 中允许",
} satisfies LocaleTranslation<typeof inviteMemberJa, "zh-CN">;
