import type { LocaleTranslation } from "@/shared/i18n";
import type { pluginsJa } from "../ja";

export default {
  catalog: "Catalogue de plugins",
  availableCount: "{{count}} disponibles",
  installedPlugins: "Plugins installés",
  enabledCount: "{{count}} activés",
  installed: "Installé",
  notInstalled: "Non installé",
  install: "Installer",
  enable: "Activer",
  disable: "Désactiver",
  enabled: "Activé",
  disabled: "Désactivé",
  runStatus: "État d’exécution",
  routeResult: "Résultat de route",
  noRouteResult: "Exécutez une route de plugin pour inspecter la réponse.",
  capabilities: "Capacités",
} satisfies LocaleTranslation<typeof pluginsJa, "fr">;
