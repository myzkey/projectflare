import type { LocaleTranslation } from "@/shared/i18n";
import type { ganttJa } from "../ja";

export default {
  title: "مخطط جانت",
  scale: {
    label: "المقياس",
    day: "يوم",
    week: "أسبوع",
    month: "شهر",
  },
  today: "اليوم",
  fitAll: "عرض النطاق الزمني الكامل",
  fitAllHint: "التبديل إلى المقياس الذي يعرض كل المهام المجدولة",
  showToday: "الانتقال إلى اليوم",
  showUndated: "إظهار غير المجدولة",
  undated: "بلا تواريخ",
  empty: "لا توجد مهام مجدولة بعد. عيّن تاريخ بدء أو استحقاق لترى المهمة هنا.",
  datedCount: "المجدول: {{dated}} / {{total}}",
  dragHint: "اسحب شريطًا لنقله، أو حافتيه لتغيير تاريخ البدء أو الاستحقاق.",
  dependencies: "التبعيات",
  columns: {
    task: "المهمة",
    start: "البدء",
    due: "الاستحقاق",
  },
  legend: "وسيلة الإيضاح",
  weekend: "عطلة نهاية الأسبوع",
  previous: "تواريخ سابقة",
  next: "تواريخ لاحقة",
  landscape: "أدر الجهاز أفقيًا لرؤية تواريخ أكثر",
} satisfies LocaleTranslation<typeof ganttJa, "ar">;
