import type { LocaleTranslation } from "@/shared/i18n";
import type { bulkEditTasksJa } from "../ja";

export default {
  select: "تحديد «{{title}}»",
  selectAll: "تحديد كل المهام المعروضة",
  bar: "تغيير المهام المحددة",
  selected: "المحدد: {{count}}",
  clear: "مسح التحديد",
  status: "الحالة",
  priority: "الأولوية",
  assignee: "المسؤول",
  due: "تاريخ الاستحقاق",
  choose: "تغيير…",
  updated: "تم تحديث المهام: {{count}}",
  updated_zero: "تم تحديث المهام: {{count}}",
  updated_one: "تم تحديث المهام: {{count}}",
  updated_two: "تم تحديث المهام: {{count}}",
  updated_few: "تم تحديث المهام: {{count}}",
  updated_many: "تم تحديث المهام: {{count}}",
} satisfies LocaleTranslation<typeof bulkEditTasksJa, "ar">;
