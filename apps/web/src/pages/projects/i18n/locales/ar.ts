import type { LocaleTranslation } from "@/shared/i18n";
import type { projectsPageJa } from "../ja";

export default {
  roadmap: "خارطة الطريق",
  roadmapDescription: "تواريخ ومعالم المشاريع ({{count}})",
  roadmapDescription_zero: "تواريخ ومعالم المشاريع ({{count}})",
  roadmapDescription_one: "تواريخ ومعالم المشاريع ({{count}})",
  roadmapDescription_two: "تواريخ ومعالم المشاريع ({{count}})",
  roadmapDescription_few: "تواريخ ومعالم المشاريع ({{count}})",
  roadmapDescription_many: "تواريخ ومعالم المشاريع ({{count}})",
  all: "جميع المشاريع",
  open: "مفتوحة: {{count}}",
  behind: "متأخر",
  onTrack: "على المسار",
  arrange: "إعادة الترتيب",
  doneArranging: "تم",
  moveUp: "نقل لأعلى",
  moveDown: "نقل لأسفل",
  resetOrder: "إعادة الترتيب الافتراضي",
  empty: "لا توجد مشاريع بعد.",
} satisfies LocaleTranslation<typeof projectsPageJa, "ar">;
