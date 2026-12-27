import type { LocaleTranslation } from "@/shared/i18n";
import type { projectSettingsNavJa } from "../ja";

export default {
  title: "Configurações do projeto",
  breadcrumb: "Você está aqui",
  overview: "Visão geral",
  tabs: {
    general: "Geral",
    milestones: "Marcos",
    categories: "Categorias",
    templates: "Modelos",
    recurrences: "Recorrentes",
    members: "Membros",
    integrations: "Integrações",
    plugins: "Plugins",
    statuses: "Status",
    import: "Importar",
    export: "Exportar",
  },
} satisfies LocaleTranslation<typeof projectSettingsNavJa, "pt-BR">;
