import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  title: "个人设置",
  display: "显示",
  language: "语言",
  languageHint: "此浏览器中的显示语言。",
  memberships: "所属",
  membershipsHelp: "你所属的组织和项目，以及你在其中的角色。",
  organization: "组织",
  projects: "项目",
  open: "打开",
  leave: "退出",
  leaveConfirm: "要退出 {{name}} 吗？在有人再次邀请你之前，你将无法打开它的项目。",
  leaveLastOwner: "你是该组织唯一的所有者。请先将其他人设为所有者。",
} satisfies LocaleTranslation<typeof accountJa, "zh-CN">;
