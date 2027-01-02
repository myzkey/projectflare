import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "Medios",
  mediaFile: "Archivo de imagen o vídeo",
  empty: "Aún no hay medios.",
  insert: "Insertar",
  attach: "Adjuntar imagen o vídeo",
  dropToComment: "Suelta para adjuntar a un comentario",
  copyMarkdown: "Copiar Markdown",
  markdownCopied: "Se ha copiado el Markdown",
} satisfies LocaleTranslation<typeof attachmentJa, "es-ES">;
