import type { LocaleTranslation } from "@/shared/i18n";
import type { pluginsJa } from "../ja";

export default {
  catalog: "Catálogo de plugins",
  availableCount: "{{count}} disponibles",
  installedPlugins: "Plugins instalados",
  enabledCount: "{{count}} habilitados",
  installed: "Instalado",
  notInstalled: "No instalado",
  install: "Instalar",
  enable: "Habilitar",
  disable: "Deshabilitar",
  enabled: "Habilitado",
  disabled: "Deshabilitado",
  runStatus: "Estado de ejecución",
  routeResult: "Resultado de ruta",
  noRouteResult: "Ejecuta una ruta de plugin para inspeccionar la respuesta.",
  capabilities: "Capacidades",
  routeCount: "{{count}} rutas",
} satisfies LocaleTranslation<typeof pluginsJa, "es-419">;
