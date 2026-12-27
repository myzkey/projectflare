import type { LocaleTranslation } from "@/shared/i18n";
import type { commentJa } from "../ja";

export default {
  title: "التعليقات",
  count: "{{count}} تعليق",
  count_zero: "لا توجد تعليقات",
  count_one: "تعليق واحد",
  count_two: "تعليقان",
  count_few: "{{count}} تعليقات",
  count_many: "{{count}} تعليقًا",
  empty: "لا توجد تعليقات بعد.",
  showMore: "عرض المزيد من التعليقات",
  expand: "قراءة المزيد",
  collapse: "عرض أقل",
  write: "اكتب تعليقًا",
  send: "إرسال التعليق",
  editComment: "تعديل التعليق",
  edited: "معدَّل",
} satisfies LocaleTranslation<typeof commentJa, "ar">;
