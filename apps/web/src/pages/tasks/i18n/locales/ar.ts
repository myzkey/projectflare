import type { LocaleTranslation } from "@/shared/i18n";
import type { taskListJa } from "../ja";

export default {
  search: "البحث في المهام",
  searchPlaceholder: "البحث في هذا المشروع",
  noMatches: "لا توجد مهام مطابقة.",
  notSet: "غير محدد",
  unassigned: "غير مُسند",
  previousMonth: "الشهر السابق",
  nextMonth: "الشهر التالي",
  previousWeek: "الأسبوع السابق",
  nextWeek: "الأسبوع التالي",
  today: "اليوم",
  calendarRange: "النطاق",
  month: "شهر",
  week: "أسبوع",
  moreTasks: "{{count}} أخرى",
  openDay: "عرض مهام {{date}} ({{count}})",
  noTasksOnDay: "لا توجد مهام في هذا اليوم.",
  noTasksThisMonth: "لا توجد مهام تستحق أو تبدأ هذا الشهر.",
  noTasksThisWeek: "لا توجد مهام تستحق أو تبدأ هذا الأسبوع.",
  undatedHidden: "لا تُعرض المهام التي ليس لها تاريخ استحقاق ولا تاريخ بدء ({{count}}).",
  undatedHidden_zero: "لا تُعرض المهام التي ليس لها تاريخ استحقاق ولا تاريخ بدء ({{count}}).",
  undatedHidden_one: "لا تُعرض المهام التي ليس لها تاريخ استحقاق ولا تاريخ بدء ({{count}}).",
  undatedHidden_two: "لا تُعرض المهام التي ليس لها تاريخ استحقاق ولا تاريخ بدء ({{count}}).",
  undatedHidden_few: "لا تُعرض المهام التي ليس لها تاريخ استحقاق ولا تاريخ بدء ({{count}}).",
  undatedHidden_many: "لا تُعرض المهام التي ليس لها تاريخ استحقاق ولا تاريخ بدء ({{count}}).",
} satisfies LocaleTranslation<typeof taskListJa, "ar">;
