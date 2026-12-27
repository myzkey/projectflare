import type { LocaleTranslation } from "@/shared/i18n";
import type { flowMetricsJa } from "../ja";

export default {
  title: "معیارهای جریان",
  period: "بازه",
  lastDays: "{{count}} روز",
  lastDays_one: "{{count}} روز",
  completed: "تکمیل‌شده",
  completedHint: "وظیفه‌هایی که در این بازه تمام شدند",
  leadTime: "میانهٔ زمان تحویل",
  leadTimeHint: "از ایجاد تا انجام",
  cycleTime: "میانهٔ زمان چرخه",
  cycleTimeHint: "از شروع تا انجام",
  rework: "دوباره‌کاری",
  reworkHint: "دفعات بازگشایی پس از انجام",
  timeInStatus: "زمان در هر وضعیت (مجموع)",
  throughput: "تکمیل‌شده در هر روز",
  throughputDay: "{{date}}: {{count}} تکمیل‌شده",
  noValue: "—",
  unknownStatus: "وضعیت حذف‌شده",
  empty:
    "در این بازه فعالیتی روی وظیفه‌ها نبوده است. معیارها از تاریخچهٔ تغییر وضعیت محاسبه می‌شوند (تغییراتی که پیش از آغاز ثبت تاریخچه انجام شده‌اند شامل نمی‌شوند).",
  loading: "در حال محاسبه…",
  duration: {
    minutes: "{{value}} دقیقه",
    hours: "{{value}} ساعت",
    days: "{{value}} روز",
  },
} satisfies LocaleTranslation<typeof flowMetricsJa, "fa">;
