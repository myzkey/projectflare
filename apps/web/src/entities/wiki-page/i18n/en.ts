import type { TranslationOf } from "@/shared/i18n";
import type { wikiJa } from "./ja";

export const wikiEn = {
  pages: "Pages",
  pageCount: "{{count}} pages",
  revisionCount: "{{count}} revisions",
  pageTitle: "Page title",
  slug: "slug",
  markdownBody: "Markdown body",
  savePage: "Save page",
  revisions: "Revisions",
  history: "History",
  lastEdited: "Last edited by {{author}} · {{date}}",
  noRevisions: "No revisions yet.",
  newPage: "New page",
  editPage: "Edit page",
  emptyPage: "This page is empty. Use Edit to write it.",
  pageCount_one: "{{count}} page",
  revisionCount_one: "{{count}} revision",
} as const satisfies TranslationOf<typeof wikiJa>;
