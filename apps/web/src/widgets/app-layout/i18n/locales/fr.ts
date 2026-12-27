import type { LocaleTranslation } from "@/shared/i18n";
import type { layoutJa } from "../ja";

export default {
  signedIn: "Connecté",
  noWorkspace: "Aucune organisation",
  noProject: "Créer un projet",
  nav: {
    overview: "Vue d’ensemble",
    plan: "Diagramme de Gantt",
    integrations: "Intégrations",
  },
  pwa: {
    offline: "Hors ligne. Les données seront actualisées après reconnexion.",
    updateAvailable: "Une nouvelle version est disponible.",
    updateNow: "Mettre à jour",
  },
} satisfies LocaleTranslation<typeof layoutJa, "fr">;
