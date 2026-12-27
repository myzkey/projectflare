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
  help: "تُعرض الحالات من أعلى هذه القائمة إلى أسفلها، وتظهر أعمدتها على اللوحة من اليمين إلى اليسار بالترتيب نفسه. تُحسب المهام في حالة معلَّمة كمكتملة ضمن المهام المنجزة، وتُستبعد من تصفية المهام المفتوحة والمتأخرة.",
  drag: "اسحب لإعادة ترتيب {{name}}",
  moveUp: "نقل {{name}} لأعلى",
  moveDown: "نقل {{name}} لأسفل",
  add: "إضافة حالة",
  errors: {
    nameTaken: "توجد حالة أخرى بهذا الاسم. اختر اسمًا آخر.",
    failed: "تعذّر حفظ الحالة. يُرجى المحاولة مجددًا.",
  },
} satisfies LocaleTranslation<typeof taskStatusesJa, "ar">;
