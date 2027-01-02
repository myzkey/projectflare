import type { LocaleTranslation } from "@/shared/i18n";
import type { shareDiagnosticsJa } from "../ja";

export default {
  title: "Diagnóstico",
  help: "Versiones, estado de disponibilidad y cantidades de tareas en segundo plano, para adjuntar a un reporte de error o a una consulta. Nada se envía automáticamente: revísalo, cópialo y compártelo tú mismo.",
  notAvailable:
    "Solo los propietarios y administradores de la organización configurada primero pueden ver el diagnóstico.",
  show: "Ver diagnóstico",
  refresh: "Actualizar",
  preview: "Lo que se copiará",
  review:
    "Revísalo antes de compartirlo. No contiene nombres, correos electrónicos, URL, tokens ni contenido de tareas o de la wiki.",
  copy: "Copiar diagnóstico",
  copied: "Diagnóstico copiado.",
  loadFailed: "No se pudo obtener el diagnóstico. Inténtalo de nuevo.",
  report: "Reportar un problema en GitHub",
} satisfies LocaleTranslation<typeof shareDiagnosticsJa, "es-419">;
