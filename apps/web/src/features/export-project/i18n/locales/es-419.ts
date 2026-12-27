import type { LocaleTranslation } from "@/shared/i18n";
import type { exportProjectJa } from "../ja";

export default {
  title: "Exportar",
  description:
    "Descarga los datos de este proyecto en un ZIP: tareas (CSV y JSON), comentarios, historial, la wiki (Markdown), miembros y configuración.",
  withFiles: "Incluir archivos adjuntos",
  download: "Descargar ZIP",
  working: "Exportando…",
  progress: "{{kind}} {{done}} / {{total}}",
  done: "Se descargó {{name}}",
  failed: "No se pudo exportar el proyecto",
} satisfies LocaleTranslation<typeof exportProjectJa, "es-419">;
