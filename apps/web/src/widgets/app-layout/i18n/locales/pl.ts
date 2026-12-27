import type { LocaleTranslation } from "@/shared/i18n";
import type { layoutJa } from "../ja";

export default {
  signedIn: "Zalogowano",
  noWorkspace: "Brak organizacji",
  noProject: "Utwórz projekt",
  nav: {
    overview: "Przegląd",
    plan: "Wykres Gantta",
    integrations: "Integracje",
  },
} satisfies LocaleTranslation<typeof layoutJa, "pl">;
