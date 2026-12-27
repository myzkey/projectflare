import type { LocaleTranslation } from "@/shared/i18n";
import type { layoutJa } from "../ja";

export default {
  signedIn: "Saioa hasita",
  noWorkspace: "Erakunderik ez",
  noProject: "Sortu proiektua",
  nav: {
    overview: "Laburpena",
    plan: "Gantt diagrama",
    integrations: "Integrazioak",
  },
} satisfies LocaleTranslation<typeof layoutJa, "eu">;
