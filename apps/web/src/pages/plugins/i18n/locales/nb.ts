import type { LocaleTranslation } from "@/shared/i18n";
import type { pluginsJa } from "../ja";

export default {
  catalog: "Katalog over programtillegg",
  availableCount: "{{count}} tilgjengelige",
  availableCount_one: "{{count}} tilgjengelig",
  installedPlugins: "Installerte programtillegg",
  enabledCount: "{{count}} aktivert",
  installed: "Installert",
  notInstalled: "Ikke installert",
  install: "Installer",
  enable: "Aktiver",
  disable: "Deaktiver",
  enabled: "Aktivert",
  disabled: "Deaktivert",
  runStatus: "Kjørestatus",
  routeResult: "Ruteresultat",
  noRouteResult: "Kjør en rute i et programtillegg for å se svaret.",
  capabilities: "Funksjoner",
  hookCount: "{{count}} kroker",
  hookCount_one: "{{count}} krok",
  routeCount: "{{count}} ruter",
  routeCount_one: "{{count}} rute",
  storageCount: "{{count}} lagre",
  storageCount_one: "{{count}} lager",
  noneInstalled: "Programtillegg du installerer, vises her.",
  adminsOnly: "Bare organisasjonens eiere og administratorer kan installere programtillegg eller slå dem av og på.",
} satisfies LocaleTranslation<typeof pluginsJa, "nb">;
