import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiJa } from "../ja";

export default {
  pages: "Páginas",
  pageCount: "{{count}} páginas",
  revisionCount: "{{count}} revisiones",
  pageTitle: "Título de página",
  markdownBody: "Contenido Markdown",
  savePage: "Guardar página",
  revisions: "Revisiones",
  history: "Historial",
} satisfies LocaleTranslation<typeof wikiJa, "es-419">;
