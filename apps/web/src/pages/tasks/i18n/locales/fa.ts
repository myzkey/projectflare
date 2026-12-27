import type { LocaleTranslation } from "@/shared/i18n";
import type { taskListJa } from "../ja";

export default {
  search: "جست‌وجوی وظیفه‌ها",
  searchPlaceholder: "جست‌وجو در این پروژه",
  noMatches: "هیچ وظیفه‌ای مطابقت ندارد.",
  notSet: "تعیین نشده",
  unassigned: "واگذارنشده",
  previousMonth: "ماه قبل",
  nextMonth: "ماه بعد",
  previousWeek: "هفتهٔ قبل",
  nextWeek: "هفتهٔ بعد",
  today: "امروز",
  calendarRange: "بازه",
  month: "ماه",
  week: "هفته",
  moreTasks: "{{count}} مورد دیگر",
  openDay: "فهرست وظیفه‌های {{date}} ({{count}})",
  noTasksOnDay: "در این روز وظیفه‌ای نیست.",
  noTasksThisMonth: "هیچ وظیفه‌ای در این ماه سررسید یا شروع ندارد.",
  noTasksThisWeek: "هیچ وظیفه‌ای در این هفته سررسید یا شروع ندارد.",
  undatedHidden: "{{count}} وظیفه که نه سررسید دارند و نه تاریخ شروع نشان داده نمی‌شوند.",
  undatedHidden_one: "{{count}} وظیفه که نه سررسید دارند و نه تاریخ شروع نشان داده نمی‌شوند.",
} satisfies LocaleTranslation<typeof taskListJa, "fa">;
