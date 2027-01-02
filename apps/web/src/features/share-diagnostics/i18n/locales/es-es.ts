import type { LocaleTranslation } from "@/shared/i18n";
import type { shareDiagnosticsJa } from "../ja";

export default {
  title: "Diagnóstico",
  help: "Versiones, estado de disponibilidad y recuentos de tareas en segundo plano, para adjuntar a un informe de error o a una consulta. No se envía nada automáticamente: revísalo, cópialo y compártelo tú mismo.",
  notAvailable:
    "Solo los propietarios y administradores de la organización configurada en primer lugar pueden ver el diagnóstico.",
  show: "Ver diagnóstico",
  refresh: "Actualizar",
  preview: "Lo que se copiará",
  review:
    "Revísalo antes de compartirlo. No contiene nombres, direcciones de correo, URL, tokens ni contenido de tareas o de la wiki.",
  copy: "Copiar diagnóstico",
  copied: "Diagnóstico copiado.",
  loadFailed: "No se ha podido obtener el diagnóstico. Inténtalo de nuevo.",
  report: "Informar de un problema en GitHub",
} satisfies LocaleTranslation<typeof shareDiagnosticsJa, "es-ES">;
