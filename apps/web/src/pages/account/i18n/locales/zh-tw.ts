import type { LocaleTranslation } from "@/shared/i18n";
import type { accountJa } from "../ja";

export default {
  leave: "退出",
  leaveConfirm: "要退出 {{name}} 嗎？在有人再次邀請你之前，你將無法開啟它的專案。",
  leaveLastOwner: "你是此組織唯一的擁有者。請先將其他人設為擁有者。",
} satisfies LocaleTranslation<typeof accountJa, "zh-TW">;
