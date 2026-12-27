import type { LocaleTranslation } from "@/shared/i18n";
import type { mentionsPanelJa } from "../ja";

export default {
  title: "برای شما",
  empty: "نام‌بردن‌ها و وظیفه‌هایی که به شما سپرده می‌شوند اینجا نمایش داده می‌شوند.",
  viewAll: "مشاهدهٔ همه",
  unread: "{{count}} مورد تازه برای شما",
  noUnread: "چیز تازه‌ای برای شما نیست",
} satisfies LocaleTranslation<typeof mentionsPanelJa, "fa">;
