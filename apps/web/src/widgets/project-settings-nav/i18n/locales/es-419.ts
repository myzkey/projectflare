import type { LocaleTranslation } from "@/shared/i18n";
import type { projectSettingsNavJa } from "../ja";

export default {
  title: "Configuración del proyecto",
  breadcrumb: "Estás aquí",
  overview: "Resumen",
  tabs: {
    general: "General",
    milestones: "Hitos",
    categories: "Categorías",
    templates: "Plantillas",
    recurrences: "Recurrentes",
    members: "Miembros",
    integrations: "Integraciones",
    plugins: "Plugins",
    statuses: "Estados",
    import: "Importar",
    export: "Exportar",
  },
} satisfies LocaleTranslation<typeof projectSettingsNavJa, "es-419">;
