import type { LocaleTranslation } from "@/shared/i18n";
import type { projectSettingsNavJa } from "../ja";

export default {
  title: "Ustawienia projektu",
  breadcrumb: "Jesteś tutaj",
  overview: "Przegląd",
  tabs: {
    general: "Ogólne",
    milestones: "Kamienie milowe",
    categories: "Kategorie",
    templates: "Szablony",
    recurrences: "Cykliczne",
    members: "Członkowie",
    integrations: "Integracje",
    plugins: "Wtyczki",
    statuses: "Statusy",
    import: "Import",
    export: "Eksport",
  },
} satisfies LocaleTranslation<typeof projectSettingsNavJa, "pl">;
