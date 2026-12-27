import type { LocaleTranslation } from "@/shared/i18n";
import type { announcementsJa } from "../ja";

export default {
  help: "اطلاعیه‌های مدیران سازمان شما و به‌روزرسانی‌های ProjectFlare.",
  list: "اطلاعیه‌ها",
  empty: "هنوز اطلاعیه‌ای نیست.",
  unread: "خوانده‌نشده",
  justNow: "همین حالا",
  markRead: "علامت‌گذاری به‌عنوان خوانده‌شده",
  markAllRead: "علامت‌گذاری همه به‌عنوان خوانده‌شده",
  releaseTitle: "ProjectFlare به {{tag}} به‌روز شد",
  releaseAvailableTitle: "ProjectFlare {{tag}} منتشر شد",
  releaseAvailableHelp: "از زبانهٔ «سیستم» در تنظیمات سازمان به‌روزرسانی کنید.",
  openUpdates: "باز کردن به‌روزرسانی‌ها",
  releaseNotes: "یادداشت‌های انتشار",
  system: "ProjectFlare",
  compose: "نوشتن اطلاعیه",
  composeTitle: "نوشتن اطلاعیه",
  composeHelp: "همهٔ اعضای سازمان آن را در «اطلاعیه‌ها» دریافت می‌کنند.",
  title: "عنوان",
  titlePlaceholder: "مثلاً: نگهداری در عصر 28 دسامبر",
  body: "جزئیات (اختیاری)",
  post: "انتشار",
  cancel: "لغو",
  delete: "حذف",
  deleteConfirm: "این اطلاعیه حذف شود؟",
  failed: "ذخیره ممکن نشد: {{message}}",
} satisfies LocaleTranslation<typeof announcementsJa, "fa">;
