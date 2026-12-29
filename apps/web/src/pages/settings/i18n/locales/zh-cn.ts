import type { LocaleTranslation } from "@/shared/i18n";
import type { settingsJa } from "../ja";

export default {
  tabs: {
    general: "常规",
    members: "成员",
    invitations: "邀请中",
    system: "系统",
    emoji: "自定义表情",
  },
  general: "组织信息",
  name: "组织名称",
  saved: "已保存组织信息。",
  members: "组织成员",
  membersHelp: "所有者和管理员可以管理所有项目。成员只能查看在项目的“成员”中被添加的项目。",
  removeConfirm: "要将 {{name}} 从组织中移除吗？此人也会从所有项目中移除。",
  removed: "已将 {{name}} 从组织中移除。",
  invitations: "待接受的邀请",
  noInvitations: "没有待接受的邀请。",
  invitedBy: "由 {{name}} 邀请",
  expires: "有效期至 {{date}}",
  project: "项目：{{name}}（{{role}}）",
  resend: "重新发送",
  resent: "已重新发送邀请。",
  resentLink: "未发送邮件。已复制新的链接。",
  revoke: "撤销",
  revoked: "已撤销邀请。",
  readOnly: "只有所有者和管理员才能更改组织设置。",
} satisfies LocaleTranslation<typeof settingsJa, "zh-CN">;
