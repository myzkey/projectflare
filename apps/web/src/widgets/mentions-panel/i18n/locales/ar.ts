import type { LocaleTranslation } from "@/shared/i18n";
import type { mentionsPanelJa } from "../ja";

export default {
  title: "لك",
  empty: "ستظهر هنا الإشارات إليك والمهام المسندة إليك.",
  viewAll: "عرض الكل",
  unread: "جديد لك: {{count}}",
  noUnread: "لا جديد لك",
} satisfies LocaleTranslation<typeof mentionsPanelJa, "ar">;
