import type { LocaleTranslation } from "@/shared/i18n";
import type { projectSettingsNavJa } from "../ja";

export default {
  title: "تنظیمات پروژه",
  breadcrumb: "شما اینجا هستید",
  overview: "نمای کلی",
  tabs: {
    general: "عمومی",
    milestones: "نقاط عطف",
    categories: "دسته‌بندی‌ها",
    templates: "الگوها",
    recurrences: "تکرارشونده",
    members: "اعضا",
    integrations: "یکپارچه‌سازی‌ها",
    plugins: "افزونه‌ها",
    statuses: "وضعیت‌ها",
    import: "درون‌ریزی",
    export: "خروجی گرفتن",
  },
} satisfies LocaleTranslation<typeof projectSettingsNavJa, "fa">;
