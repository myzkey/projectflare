import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  unread: "خوانده‌نشده",
  action: {
    assigned: "{{actor}} {{task}} را به شما سپرد",
    commented: "{{actor}} روی {{task}} دیدگاه گذاشت",
    mentioned: "{{actor}} در {{task}} از شما نام برد",
  },
  someone: "سامانهٔ خودکار",
  assignedByAutomation: "سامانهٔ خودکار {{task}} را به شما سپرد",
  aTask: "یک وظیفه",
  time: {
    justNow: "همین حالا",
  },
  markRead: "علامت‌گذاری به‌عنوان خوانده‌شده",
  markUnread: "علامت‌گذاری به‌عنوان خوانده‌نشده",
  markAllRead: "علامت‌گذاری همه به‌عنوان خوانده‌شده",
} satisfies LocaleTranslation<typeof inboxJa, "fa">;
