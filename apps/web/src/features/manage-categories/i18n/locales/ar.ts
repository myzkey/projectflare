import type { LocaleTranslation } from "@/shared/i18n";
import type { manageCategoriesJa } from "../ja";

export default {
  title: "الفئات",
  description: "أنواع العمل، مثل التصميم أو التنفيذ أو التوثيق. يُختار أحدها من هنا في نموذج المهمة وتفاصيلها.",
  empty: "لا توجد فئات بعد. أضف واحدة أدناه.",
  name: "الاسم",
  color: "اللون",
  tasks: "المهام: {{count}}",
  tasks_zero: "المهام: {{count}}",
  tasks_one: "المهام: {{count}}",
  tasks_two: "المهام: {{count}}",
  tasks_few: "المهام: {{count}}",
  tasks_many: "المهام: {{count}}",
  noTasks: "لا توجد مهام",
  add: "إضافة فئة",
  newName: "فئة جديدة (مثال: التصميم)",
  remove: "حذف {{name}}",
  removeConfirm: "اضغط مرة أخرى للحذف. تبقى مهامها، بلا فئة.",
  readOnly: "يمكن لمحرري المشروع ومشرفيه تغيير فئاته.",
  errors: {
    category_name_required: "أدخل اسمًا.",
    category_name_too_long: "استخدم 60 حرفًا على الأكثر.",
    category_name_taken: "توجد فئة أخرى بهذا الاسم.",
    category_color_invalid: "اللون غير صالح.",
    failed: "تعذّر الحفظ.",
  },
} satisfies LocaleTranslation<typeof manageCategoriesJa, "ar">;
