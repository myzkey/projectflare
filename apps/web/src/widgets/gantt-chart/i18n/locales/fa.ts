import type { LocaleTranslation } from "@/shared/i18n";
import type { ganttJa } from "../ja";

export default {
  title: "نمودار گانت",
  scale: {
    label: "مقیاس",
    day: "روز",
    week: "هفته",
    month: "ماه",
  },
  today: "امروز",
  fitAll: "نمایش همه",
  fitAllHint: "رفتن به مقیاسی که همهٔ وظیفه‌های زمان‌بندی‌شده را نشان می‌دهد",
  showToday: "رفتن به امروز",
  showUndated: "نمایش زمان‌بندی‌نشده‌ها",
  undated: "بدون تاریخ",
  empty: "هنوز وظیفهٔ زمان‌بندی‌شده‌ای نیست. تاریخ شروع یا سررسید تعیین کنید تا وظیفه اینجا دیده شود.",
  datedCount: "{{dated}} از {{total}} زمان‌بندی‌شده",
  dragHint: "نوار را بکشید تا جابه‌جا شود، یا لبه‌هایش را بکشید تا تاریخ شروع یا سررسید تغییر کند.",
  dependencies: "وابستگی‌ها",
  columns: {
    task: "وظیفه",
    start: "شروع",
    due: "سررسید",
  },
  legend: "راهنما",
  weekend: "آخر هفته",
  previous: "تاریخ‌های قبل",
  next: "تاریخ‌های بعد",
  landscape: "برای دیدن تاریخ‌های بیشتر دستگاه را افقی کنید",
} satisfies LocaleTranslation<typeof ganttJa, "fa">;
