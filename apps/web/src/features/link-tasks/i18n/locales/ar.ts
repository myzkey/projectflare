import type { LocaleTranslation } from "@/shared/i18n";
import type { linkTasksJa } from "../ja";

export default {
  title: "التبعيات",
  count: "{{count}} تبعية",
  count_zero: "لا توجد تبعيات",
  count_one: "تبعية واحدة",
  count_two: "تبعيتان",
  count_few: "{{count}} تبعيات",
  count_many: "{{count}} تبعية",
  hint: "تبدأ المهمة الثانية بعد انتهاء الأولى.",
  empty: "لا توجد تبعيات بعد.",
  submit: "ربط المهام",
  predecessor: "تُنجز أولًا",
  successor: "ثم تبدأ",
  sameTask: "اختر مهمتين مختلفتين.",
} satisfies LocaleTranslation<typeof linkTasksJa, "ar">;
