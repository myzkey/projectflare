import type { LocaleTranslation } from "@/shared/i18n";
import type { projectSettingsNavJa } from "../ja";

export default {
  title: "Projekteinstellungen",
  breadcrumb: "Sie sind hier",
  overview: "Übersicht",
  tabs: {
    general: "Allgemein",
    milestones: "Meilensteine",
    categories: "Kategorien",
    templates: "Vorlagen",
    recurrences: "Wiederkehrend",
    members: "Mitglieder",
    integrations: "Integrationen",
    plugins: "Plugins",
    import: "Import",
    export: "Export",
    statuses: "Status",
  },
} satisfies LocaleTranslation<typeof projectSettingsNavJa, "de">;
