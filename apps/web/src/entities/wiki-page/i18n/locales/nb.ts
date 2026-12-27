import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiJa } from "../ja";

export default {
  pages: "Sider",
  pageCount: "{{count}} sider",
  revisionCount: "{{count}} revisjoner",
  pageTitle: "Sidetittel",
  markdownBody: "Markdown-innhold",
  savePage: "Lagre side",
  revisions: "Revisjoner",
  history: "Historikk",
} satisfies LocaleTranslation<typeof wikiJa, "nb">;
