import type { LocaleTranslation } from "@/shared/i18n";
import type { manageMilestonesJa } from "../ja";

export default {
  title: "المعالم",
  description:
    "النقاط التي يعمل المشروع نحوها، مثل إصدار أو مراجعة. ضع المهام في معلم لترى مدى تقدّمه في النظرة العامة ومخطط جانت.",
  empty: "لا توجد معالم بعد. أضف واحدًا أدناه.",
  name: "الاسم",
  due: "تاريخ الاستحقاق",
  tasks: "اكتملت {{done}} من {{total}} مهمة",
  noTasks: "لا توجد مهام",
  add: "إضافة معلم",
  newName: "معلم جديد (مثال: إصدار تجريبي)",
  remove: "حذف {{name}}",
  removeConfirm: "اضغط مرة أخرى للحذف. تبقى مهامه، بلا معلم.",
  readOnly: "يمكن لمحرري المشروع ومشرفيه تغيير معالمه.",
  errors: {
    milestone_name_required: "أدخل اسمًا.",
    milestone_name_too_long: "استخدم 120 حرفًا على الأكثر.",
    milestone_name_taken: "يوجد معلم آخر بهذا الاسم.",
    milestone_due_invalid: "تاريخ الاستحقاق ليس تاريخًا صالحًا.",
    failed: "تعذّر الحفظ.",
  },
} satisfies LocaleTranslation<typeof manageMilestonesJa, "ar">;
