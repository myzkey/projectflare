import type { LocaleTranslation } from "@/shared/i18n";
import type { attachmentJa } from "../ja";

export default {
  title: "Mídia",
  mediaFile: "Arquivo de imagem ou vídeo",
  empty: "Nenhuma mídia ainda.",
  insert: "Inserir",
  attach: "Anexar imagem ou vídeo",
  dropToComment: "Solte para anexar a um comentário",
  copyMarkdown: "Copiar Markdown",
  markdownCopied: "Markdown copiado",
} satisfies LocaleTranslation<typeof attachmentJa, "pt-BR">;
