import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiJa } from "../ja";

export default {
  pages: "Páginas",
  pageCount: "{{count}} páginas",
  revisionCount: "{{count}} revisões",
  pageTitle: "Título da página",
  markdownBody: "Conteúdo Markdown",
  savePage: "Salvar página",
  revisions: "Revisões",
  history: "Histórico",
} satisfies LocaleTranslation<typeof wikiJa, "pt-BR">;
