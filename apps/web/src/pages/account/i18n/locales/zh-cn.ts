import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  leave: "退出",
  leaveConfirm: "要退出 {{name}} 吗？在有人再次邀请你之前，你将无法打开它的项目。",
  leaveLastOwner: "你是该组织唯一的所有者。请先将其他人设为所有者。",
} satisfies LocaleTranslation<typeof accountJa, "zh-CN">;
