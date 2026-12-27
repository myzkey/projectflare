import type { LocaleTranslation } from "@/shared/i18n";
import type { taskStatusesJa } from "../ja";

export default {
  title: "الحالات",
  count: "{{count}} حالة",
  count_zero: "لا توجد حالات",
  count_one: "حالة واحدة",
  count_two: "حالتان",
  count_few: "{{count}} حالات",
  count_many: "{{count}} حالة",
  name: "اسم الحالة",
  color: "لون الحالة",
  position: "الموضع",
  new: "حالة جديدة",
  done: "مكتملة",
  help: "أعمدة اللوحة وحالات المهام، من اليسار إلى اليمين بهذا الترتيب. تُحسب المهام في حالة معلَّمة كمكتملة على أنها منجزة في التقدم، وتُستبعد من تصفية «المفتوحة» ومن المتأخرة.",
  drag: "اسحب لإعادة ترتيب {{name}}",
  moveUp: "نقل {{name}} لأعلى",
  moveDown: "نقل {{name}} لأسفل",
  add: "إضافة حالة",
  errors: {
    nameTaken: "توجد حالة أخرى بهذا الاسم. اختر اسمًا آخر.",
    failed: "تعذّر حفظ الحالة. يُرجى المحاولة مجددًا.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "ar">;
