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
  draftFound: "You have an unsaved draft from {{date}}.",
  draftFoundConflict:
    "You have an unsaved draft from {{date}}. The page has changed since, so you will see the differences when you save.",
  restoreDraft: "Restore draft",
  discardDraft: "Discard",
  conflictTitle: "Someone saved first",
  conflictHelp:
    "This page changed while you were editing. Below are your changes compared with the latest version. Your edit is kept as a draft.",
  conflictDiff: "Latest version → your edit",
  keepMine: "Overwrite with mine",
  takeTheirs: "Load the latest version",
  continueEditing: "Keep editing",
  compare: "Changes",
  restoreRevision: "Restore this version",
  restoreConfirm: "Restore this version? It is saved as a new version; the history is kept.",
  restored: "Version restored.",
  revisionNumber: "Version {{number}}",
  diffWithPrevious: "Changes from the previous version",
} as const satisfies TranslationOf<typeof wikiJa>;
