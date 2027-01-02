import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "Medios",
  mediaFile: "Archivo de imagen o video",
  empty: "Aún no hay medios.",
  insert: "Insertar",
  attach: "Adjuntar imagen o video",
  dropToComment: "Suelta para adjuntar a un comentario",
  copyMarkdown: "Copiar Markdown",
  markdownCopied: "Se copió el Markdown",
} satisfies LocaleTranslation<typeof attachmentJa, "es-419">;
