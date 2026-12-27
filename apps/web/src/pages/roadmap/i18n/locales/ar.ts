import type { LocaleTranslation } from "@/shared/i18n";
import type { roadmapJa } from "../ja";

export default {
  title: "خارطة الطريق",
  expandAll: "توسيع الكل",
  collapseAll: "طي الكل",
  projectCount: "المشاريع: {{count}}",
  noProjects: "لا توجد مشاريع لعرضها.",
  truncated: "بعض المهام غير معروضة لكثرتها.",
  unscheduled: "بلا تواريخ",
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
