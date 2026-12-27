import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxPageJa } from "../ja";

export default {
  tabs: { notifications: "اعلان‌ها", announcements: "اطلاعیه‌ها" },
  list: "اعلان‌ها",
  show: "نمایش",
  all: "همه",
  unread: "خوانده‌نشده",
  unreadCount: "{{count}} خوانده‌نشده",
  help: "وظیفه‌هایی که به شما سپرده می‌شوند، دیدگاه‌ها روی وظیفه‌های شما و نام‌بردن‌های @ به اینجا می‌رسند. برای نام بردن از کسی در دیدگاه، «@» و سپس نام او (یا بخش ایمیلش پیش از @) را بنویسید.",
  empty: "هنوز اعلانی نیست. وقتی کسی وظیفه‌ای به شما بسپارد یا از شما نام ببرد، اینجا نمایش داده می‌شود.",
  emptyUnread: "اعلان خوانده‌نشده‌ای نیست.",
  showMore: "نمایش بیشتر",
} satisfies LocaleTranslation<typeof inboxPageJa, "fa">;
