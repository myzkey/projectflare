import type { LocaleTranslation } from "@/shared/i18n";
import type { pluginsJa } from "../ja";

export default {
  catalog: "Catálogo de plugins",
  availableCount: "{{count}} disponibles",
  availableCount_one: "{{count}} disponible",
  installedPlugins: "Plugins instalados",
  enabledCount: "{{count}} habilitados",
  enabledCount_one: "{{count}} habilitado",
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
  hookCount_one: "{{count}} hook",
  hookCount_many: "{{count}} hooks",
  hookCount: "{{count}} hooks",
  routeCount_one: "{{count}} ruta",
  routeCount_many: "{{count}} rutas",
  routeCount: "{{count}} rutas",
  storageCount_one: "{{count}} almacén",
  storageCount_many: "{{count}} almacenes",
  storageCount: "{{count}} almacenes",
  noneInstalled: "Aquí aparecerán los plugins que instales.",
  adminsOnly:
    "Solo los propietarios y administradores de la organización pueden instalar plugins o activarlos y desactivarlos.",
} satisfies LocaleTranslation<typeof pluginsJa, "es-419">;
