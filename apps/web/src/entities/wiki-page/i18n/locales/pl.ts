import type { LocaleTranslation } from "@/shared/i18n";
import type { wikiJa } from "../ja";

export default {
  pages: "Strony",
  pageCount: "{{count}} stron",
  revisionCount: "{{count}} rewizji",
  pageTitle: "Tytuł strony",
  markdownBody: "Treść Markdown",
  savePage: "Zapisz stronę",
  revisions: "Rewizje",
  history: "Historia",
} satisfies LocaleTranslation<typeof wikiJa, "pl">;
