import type { LocaleTranslation } from "@/shared/i18n";
import type { flowMetricsJa } from "../ja";

export default {
  title: "مقاييس التدفق",
  period: "الفترة",
  lastDays: "{{count}} يوم",
  lastDays_zero: "{{count}} يوم",
  lastDays_one: "{{count}} يوم",
  lastDays_two: "يومين",
  lastDays_few: "{{count}} أيام",
  lastDays_many: "{{count}} يومًا",
  completed: "المكتملة",
  completedHint: "المهام المنجزة خلال الفترة",
  leadTime: "وسيط مدة التسليم",
  leadTimeHint: "من الإنشاء حتى الإنجاز",
  cycleTime: "وسيط مدة الدورة",
  cycleTimeHint: "من البدء حتى الإنجاز",
  rework: "إعادة العمل",
  reworkHint: "مرات إعادة الفتح بعد الإنجاز",
  timeInStatus: "الوقت في كل حالة (الإجمالي)",
  throughput: "المكتملة يوميًا",
  throughputDay: "{{date}}: اكتمل {{count}}",
  noValue: "—",
  unknownStatus: "حالة محذوفة",
  empty:
    "لا يوجد نشاط للمهام في هذه الفترة. تأتي المقاييس من سجل تغييرات الحالة (لا تُضمَّن التغييرات التي أُجريت قبل بدء تسجيل السجل).",
  loading: "جار الحساب…",
  duration: {
    minutes: "{{value}} دقيقة",
    hours: "{{value}} ساعة",
    days: "{{value}} يوم",
  },
} satisfies LocaleTranslation<typeof flowMetricsJa, "ar">;
