import type { LocaleTranslation } from "@/shared/i18n";
import type { inboxJa } from "../ja";

export default {
  title: "صندوق ورودی",
  unread: "خوانده‌نشده",
  action: {
    assigned: "{{task}} را به شما سپرد",
    commented: "روی {{task}} دیدگاه گذاشت",
    mentioned: "در {{task}} از شما نام برد",
  },
  someone: "یک خودکارسازی",
  aTask: "یک وظیفه",
  time: {
    justNow: "همین حالا",
  },
  markRead: "علامت‌گذاری به‌عنوان خوانده‌شده",
  markUnread: "علامت‌گذاری به‌عنوان خوانده‌نشده",
  markAllRead: "علامت‌گذاری همه به‌عنوان خوانده‌شده",
} satisfies LocaleTranslation<typeof inboxJa, "fa">;
