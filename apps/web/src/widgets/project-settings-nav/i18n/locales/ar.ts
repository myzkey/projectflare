import type { LocaleTranslation } from "@/shared/i18n";
import type { projectSettingsNavJa } from "../ja";

export default {
  title: "إعدادات المشروع",
  breadcrumb: "أنت هنا",
  overview: "نظرة عامة",
  tabs: {
    general: "عام",
    milestones: "المعالم",
    categories: "الفئات",
    templates: "القوالب",
    recurrences: "المهام المتكررة",
    members: "الأعضاء",
    integrations: "التكاملات",
    plugins: "الإضافات",
    statuses: "الحالات",
    import: "الاستيراد",
    export: "التصدير",
  },
} satisfies LocaleTranslation<typeof projectSettingsNavJa, "ar">;
