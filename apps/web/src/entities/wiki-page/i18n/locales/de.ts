import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiJa } from "../ja";

export default {
  pages: "Seiten",
  pageCount: "{{count}} Seiten",
  revisionCount: "{{count}} Revisionen",
  pageTitle: "Seitentitel",
  slug: "Slug",
  markdownBody: "Markdown-Inhalt",
  savePage: "Seite speichern",
  revisions: "Revisionen",
  history: "Verlauf",
} satisfies LocaleTranslation<typeof wikiJa, "de">;
