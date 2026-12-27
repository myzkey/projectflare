import type { LocaleTranslation } from "@/shared/i18n";
import type { projectSettingsNavJa } from "../ja";

export default {
  title: "Prosjektinnstillinger",
  breadcrumb: "Du er her",
  overview: "Oversikt",
  tabs: {
    general: "Generelt",
    milestones: "Milepæler",
    categories: "Kategorier",
    templates: "Maler",
    recurrences: "Gjentakende",
    members: "Medlemmer",
    integrations: "Integrasjoner",
    plugins: "Programtillegg",
    import: "Import",
    export: "Eksport",
    statuses: "Statuser",
  },
} satisfies LocaleTranslation<typeof projectSettingsNavJa, "nb">;
