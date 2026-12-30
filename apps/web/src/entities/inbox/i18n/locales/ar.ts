import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  unread: "غير مقروء",
  action: {
    assigned: "تم إسناد المهمة {{task}} إليك بواسطة {{actor}}",
    commented: "تعليق من {{actor}} على {{task}}",
    mentioned: "إشارة إليك من {{actor}} في {{task}}",
  },
  someone: "أتمتة",
  assignedByAutomation: "تم إسناد المهمة {{task}} إليك بواسطة أتمتة",
  aTask: "مهمة",
  time: {
    justNow: "الآن",
  },
  markRead: "وضع علامة كمقروء",
  markUnread: "وضع علامة كغير مقروء",
  markAllRead: "وضع علامة على الكل كمقروء",
} satisfies LocaleTranslation<typeof inboxJa, "ar">;
