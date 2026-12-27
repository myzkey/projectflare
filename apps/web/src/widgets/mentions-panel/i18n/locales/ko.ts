import type { LocaleTranslation } from "@/shared/i18n";
import type { mentionsPanelJa } from "../ja";

export default {
  title: "나에게 온 알림",
  empty: "나를 멘션하거나 나에게 작업이 할당되면 여기에 표시됩니다.",
  viewAll: "모두 보기",
  unread: "나에게 온 알림 {{count}}개",
  noUnread: "나에게 온 새 알림이 없습니다",
} satisfies LocaleTranslation<typeof mentionsPanelJa, "ko">;
