import type { LocaleTranslation } from "@/shared/i18n";
import type { layoutJa } from "../ja";

export default {
  signedIn: "Logget inn",
  noWorkspace: "Ingen organisasjon",
  noProject: "Opprett prosjekt",
  nav: {
    overview: "Oversikt",
    plan: "Gantt-diagram",
    integrations: "Integrasjoner",
  },
} satisfies LocaleTranslation<typeof layoutJa, "nb">;
