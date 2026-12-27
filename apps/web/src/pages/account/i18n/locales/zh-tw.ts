import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  title: "個人設定",
  display: "顯示",
  language: "語言",
  languageHint: "此瀏覽器中的顯示語言。",
  memberships: "所屬",
  membershipsHelp: "你所屬的組織和專案，以及你在其中的角色。",
  organization: "組織",
  projects: "專案",
  open: "開啟",
  leave: "退出",
  leaveConfirm: "要退出 {{name}} 嗎？在有人再次邀請你之前，你將無法開啟它的專案。",
  leaveLastOwner: "你是此組織唯一的擁有者。請先將其他人設為擁有者。",
} satisfies LocaleTranslation<typeof accountJa, "zh-TW">;
