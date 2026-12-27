import type { LocaleTranslation } from "@/shared/i18n";
import type { pluginsJa } from "../ja";

export default {
  catalog: "Plugin-katalogoa",
  availableCount: "{{count}} eskuragarri",
  installedPlugins: "Instalatutako pluginak",
  enabledCount: "{{count}} gaituta",
  installed: "Instalatuta",
  notInstalled: "Instalatu gabe",
  install: "Instalatu",
  enable: "Gaitu",
  disable: "Desgaitu",
  enabled: "Gaituta",
  disabled: "Desgaituta",
  runStatus: "Exekuzio-egoera",
  routeResult: "Bidearen emaitza",
  noRouteResult: "Exekutatu pluginaren bide bat erantzuna ikuskatzeko.",
  capabilities: "Baimenak",
  hookCount: "{{count}} hook",
  hookCount_one: "Hook {{count}}",
  routeCount: "{{count}} bide",
  routeCount_one: "Bide {{count}}",
  storageCount: "{{count}} biltegiratze",
  storageCount_one: "Biltegiratze {{count}}",
  noneInstalled: "Instalatzen dituzun pluginak hemen agertzen dira.",
} satisfies LocaleTranslation<typeof pluginsJa, "eu">;
