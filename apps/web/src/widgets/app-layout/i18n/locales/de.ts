import type { LocaleTranslation } from "@/shared/i18n";
import type { layoutJa } from "../ja";

export default {
  signedIn: "Angemeldet",
  noWorkspace: "Keine Organisation",
  noProject: "Projekt erstellen",
  nav: {
    overview: "Übersicht",
    plan: "Gantt-Diagramm",
    integrations: "Integrationen",
  },
} satisfies LocaleTranslation<typeof layoutJa, "de">;
