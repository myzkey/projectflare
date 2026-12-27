import type { LocaleTranslation } from "@/shared/i18n";
import type { projectSettingsNavJa } from "../ja";

export default {
  title: "Paramètres du projet",
  breadcrumb: "Vous êtes ici",
  overview: "Vue d’ensemble",
  tabs: {
    general: "Général",
    milestones: "Jalons",
    categories: "Catégories",
    templates: "Modèles",
    recurrences: "Récurrences",
    members: "Membres",
    integrations: "Intégrations",
    plugins: "Plugins",
    statuses: "Statuts",
    import: "Importation",
    export: "Exportation",
  },
} satisfies LocaleTranslation<typeof projectSettingsNavJa, "fr">;
