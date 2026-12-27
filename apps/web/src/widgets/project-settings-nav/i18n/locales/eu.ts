import type { LocaleTranslation } from "@/shared/i18n";
import type { projectSettingsNavJa } from "../ja";

export default {
  title: "Proiektuaren ezarpenak",
  breadcrumb: "Hemen zaude",
  overview: "Laburpena",
  tabs: {
    general: "Orokorra",
    milestones: "Mugarriak",
    categories: "Kategoriak",
    templates: "Txantiloiak",
    recurrences: "Errepikakorrak",
    members: "Kideak",
    integrations: "Integrazioak",
    plugins: "Pluginak",
    statuses: "Egoerak",
    import: "Inportatu",
    export: "Esportatu",
  },
} satisfies LocaleTranslation<typeof projectSettingsNavJa, "eu">;
