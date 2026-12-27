import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxPageJa } from "../ja";

export default {
  tabs: { notifications: "الإشعارات", announcements: "الإعلانات" },
  list: "الإشعارات",
  show: "عرض",
  all: "الكل",
  unread: "غير مقروء",
  unreadCount: "غير المقروءة: {{count}}",
  help: "تصل إلى هنا المهام المسندة إليك والتعليقات على مهامك والإشارات (@). للإشارة إلى شخص في تعليق، اكتب «@» متبوعة باسمه (أو بجزء بريده الإلكتروني قبل @).",
  empty: "لا توجد إشعارات بعد. تظهر هنا عندما يسند إليك أحد مهمة أو يشير إليك.",
  emptyUnread: "لا توجد إشعارات غير مقروءة.",
  showMore: "عرض المزيد",
} satisfies LocaleTranslation<typeof inboxPageJa, "ar">;
