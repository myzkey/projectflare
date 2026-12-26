import type { TranslationOf } from "@/shared/i18n";
import type { projectSettingsNavJa } from "./ja";

export const projectSettingsNavEn = {
  title: "Project settings",
  breadcrumb: "You are here",
  overview: "Overview",
  tabs: {
    general: "General",
    milestones: "Milestones",
    categories: "Categories",
    templates: "Templates",
    recurrences: "Recurring",
    members: "Members",
    integrations: "Integrations",
    plugins: "Plugins",
    import: "Import",
    export: "Export",
    statuses: "Statuses",
  },
} as const satisfies TranslationOf<typeof projectSettingsNavJa>;
