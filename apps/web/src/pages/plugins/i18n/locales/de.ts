import type { LocaleTranslation } from "@/shared/i18n";
import type { pluginsJa } from "../ja";

export default {
  catalog: "Plugin-Katalog",
  availableCount: "{{count}} verfügbar",
  installedPlugins: "Installierte Plugins",
  enabledCount: "{{count}} aktiviert",
  installed: "Installiert",
  notInstalled: "Nicht installiert",
  install: "Installieren",
  enable: "Aktivieren",
  disable: "Deaktivieren",
  enabled: "Aktiviert",
  disabled: "Deaktiviert",
  runStatus: "Ausführungsstatus",
  routeResult: "Ergebnis der Route",
  noRouteResult: "Führen Sie eine Route des Plugins aus, um die Antwort zu prüfen.",
  capabilities: "Berechtigungen",
  hookCount: "{{count}} Hooks",
  hookCount_one: "{{count}} Hook",
  routeCount: "{{count}} Routen",
  routeCount_one: "{{count}} Route",
  storageCount: "{{count}} Speicher",
  storageCount_one: "{{count}} Speicher",
  noneInstalled: "Installierte Plugins erscheinen hier.",
  adminsOnly: "Nur Eigentümer und Admins der Organisation können Plugins installieren oder ein- und ausschalten.",
} satisfies LocaleTranslation<typeof pluginsJa, "de">;
