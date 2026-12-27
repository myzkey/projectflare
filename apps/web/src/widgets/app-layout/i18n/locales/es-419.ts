import type { LocaleTranslation } from "@/shared/i18n";
import type { layoutJa } from "../ja";

export default {
  signedIn: "Sesión iniciada",
  noWorkspace: "Sin organización",
  noProject: "Crear un proyecto",
  nav: {
    overview: "Resumen",
    plan: "Diagrama de Gantt",
    integrations: "Integraciones",
  },
  pwa: {
    offline: "Sin conexión. Los datos se actualizarán al reconectar.",
    updateAvailable: "Hay una nueva versión disponible.",
    updateNow: "Actualizar",
  },
} satisfies LocaleTranslation<typeof layoutJa, "es-419">;
