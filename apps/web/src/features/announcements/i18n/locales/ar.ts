import type { LocaleTranslation } from "@/shared/i18n";
import type { announcementsJa } from "../ja";

export default {
  help: "إعلانات من مشرفي مؤسستك، وتحديثات ProjectFlare.",
  list: "الإعلانات",
  empty: "لا توجد إعلانات بعد.",
  unread: "غير مقروء",
  justNow: "الآن",
  markRead: "وضع علامة كمقروء",
  markAllRead: "وضع علامة على الكل كمقروء",
  releaseTitle: "تم تحديث ProjectFlare إلى {{tag}}",
  releaseAvailableTitle: "صدر ProjectFlare {{tag}}",
  releaseAvailableHelp: "حدّث من علامة التبويب «النظام» في إعدادات المؤسسة.",
  openUpdates: "فتح التحديثات",
  releaseNotes: "ملاحظات الإصدار",
  system: "ProjectFlare",
  compose: "كتابة إعلان",
  composeTitle: "كتابة إعلان",
  composeHelp: "يصل إلى الجميع في المؤسسة ضمن «الإعلانات».",
  title: "العنوان",
  titlePlaceholder: "مثال: صيانة مساء 28 ديسمبر",
  body: "التفاصيل (اختياري)",
  post: "نشر",
  cancel: "إلغاء",
  delete: "حذف",
  deleteConfirm: "حذف هذا الإعلان؟",
  failed: "تعذّر الحفظ: {{message}}",
} satisfies LocaleTranslation<typeof announcementsJa, "ar">;
