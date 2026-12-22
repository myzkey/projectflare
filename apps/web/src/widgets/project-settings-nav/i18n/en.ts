import type { TranslationOf } from "@/shared/i18n";
import type { projectSettingsNavJa } from "./ja";

export const projectSettingsNavEn = {
  title: "Project settings",
  breadcrumb: "You are here",
  overview: "Overview",
  tabs: {
    general: "General",
    milestones: "Milestones",
    members: "Members",
    roles: "Roles",
    integrations: "Integrations",
    plugins: "Plugins",
    export: "Export",
  },
} as const satisfies TranslationOf<typeof projectSettingsNavJa>;
