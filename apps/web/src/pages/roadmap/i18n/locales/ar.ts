import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "خارطة الطريق",
  expandAll: "توسيع الكل",
  collapseAll: "طي الكل",
  projectCount: "المشاريع: {{count}}",
  projectCount_zero: "المشاريع: {{count}}",
  projectCount_one: "المشاريع: {{count}}",
  projectCount_two: "المشاريع: {{count}}",
  projectCount_few: "المشاريع: {{count}}",
  projectCount_many: "المشاريع: {{count}}",
  noProjects: "لا توجد مشاريع لعرضها.",
  truncated: "بعض المهام غير معروضة لكثرتها.",
  unscheduled: "بلا تواريخ",
  archivedCount: "المؤرشفة: {{count}}",
  archivedCount_zero: "المؤرشفة: {{count}}",
  archivedCount_one: "المؤرشفة: {{count}}",
  archivedCount_two: "المؤرشفة: {{count}}",
  archivedCount_few: "المؤرشفة: {{count}}",
  archivedCount_many: "المؤرشفة: {{count}}",
  columns: {
    project: "المشروع",
    state: "الحالة",
    progress: "التقدم",
  },
  state: {
    done: "تم",
    late: "متأخر",
    atRisk: "معرّض للخطر",
    notStarted: "لم يبدأ",
    onTrack: "على المسار",
  },
  legend: {
    label: "وسيلة الإيضاح",
    progress: "التقدم",
    milestone: "المعلم",
  },
} satisfies LocaleTranslation<typeof roadmapJa, "ar">;
