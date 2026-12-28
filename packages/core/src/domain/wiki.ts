import { ApplicationError } from "./errors";
import { type Brand, invalid, parseText } from "./values";

/**
 * A wiki page as the domain sees it: camelCase fields and its slug as a WikiSlug, independent of how a database
 * stores it (the repositories' mapper turns rows into pages) or how HTTP and MCP show it (a presenter gives today's
 * JSON).
 */
export type WikiPage = {
  id: string;
  projectId: string;
  /** The page it sits under in the tree; null at the top. */
  parentPageId: string | null;
  title: string;
  /** Its name in links, unique in its project (one older rules made is kept as it is). */
  slug: WikiSlug;
  bodyMarkdown: string;
  createdByUserId: string | null;
  updatedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
  /** Increases with every saved change; updates name the revision they started from. */
  revision: number;
  /** Its place among the pages under the same parent: smaller first; equal ones, the most recently edited first. */
  position?: number;
};

/** A page without its body (a search result's page). */
export type WikiPageSummary = Omit<WikiPage, "bodyMarkdown">;

/**
 * A page in the list of a project's pages (the tree): only what the tree, its filter, the breadcrumbs and the
 * editor's parent picker show, and the revision a restore names. Its slug, authors, times and body come with the
 * page itself.
 */
export type WikiTreePage = Pick<WikiPage, "id" | "parentPageId" | "title" | "revision">;

/** A page's place in the tree: what creating, moving and re-parenting pages need (never the body). */
export type WikiPagePlace = Pick<WikiPage, "id" | "parentPageId" | "position">;

/** A page found by a search: its summary and the start of its body. */
export type WikiSearchResult = WikiPageSummary & { excerpt: string };

/** One saved version of a page's text. The fields marked "read with the revision" are filled when one is read. */
export type WikiRevision = {
  id: string;
  pageId: string;
  bodyMarkdown: string;
  authorUserId: string | null;
  /** Read with the revision: its author's name (null: none, or the author is gone). */
  authorName?: string | null;
  createdAt: string;
  /** The page's revision this one made (1 for a new page); null on revisions from before they were numbered. */
  revisionNumber?: number | null;
  /** The page's title as this revision saved it (null on revisions from before titles were kept). */
  title?: string | null;
  /** The revision whose text this one put back, if it was a restore. */
  restoredFromRevisionId?: string | null;
};

/** A revision in a page's history list: everything but its body, which is read one revision at a time. */
export type WikiRevisionSummary = Omit<WikiRevision, "bodyMarkdown">;

/**
 * How many revisions a page keeps (docs/limits.md): every save stores the whole body, so older ones are deleted when
 * a save makes one too many. The history list shows at most this many.
 */
export const wikiRevisionsKept = 50;

/**
 * How many characters of revision bodies a page keeps: past this, its oldest revisions are deleted too. The newest
 * revision (the page's current text) is always kept.
 */
export const wikiRevisionCharactersKept = 5_000_000;

/**
 * The most pages a project holds (docs/limits.md), as many as its tasks (`maxTasksPerProject`). Every list of a
 * project's pages (the tree) and every create or move reads all of them, without bodies; this bounds what that costs.
 */
export const maxWikiPagesPerProject = 10_000;

/** The answer when a project already holds `maxWikiPagesPerProject` pages: 409, for every way of making one. */
export function wikiPageLimitReached() {
  return new ApplicationError("wiki_page_limit_reached", 409, {
    limit: "wikiPagesPerProject",
    max: maxWikiPagesPerProject,
  });
}

/** A page's slug: lower-case letters, digits and single dashes, at most `wikiSlugMaxLength`, never empty. */
export type WikiSlug = Brand<string, "Text" | "WikiSlug">;

/** The longest slug a page gets (a number added to a taken one stays within it). */
export const wikiSlugMaxLength = 100;

/** The longest slug a request may send, before it is made into a slug. */
export const wikiSlugInputMaxLength = 200;

/** The slug of a page whose title has no letters or digits a slug can keep (a title in Japanese, say). */
export const wikiSlugFallback = "page";

/** Room left for "-2", "-10", ... after a slug's base when it is taken. */
const numberRoom = 6;

/** Letters and digits of `value` in lower case, joined by single dashes (accents dropped: "Café" is "cafe"). */
function slugPart(value: string, max: number): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

/** The slug a page's title gives: never empty (`wikiSlugFallback`), short enough to be numbered. */
export function wikiSlugFrom(title: string): WikiSlug {
  return (slugPart(title, wikiSlugMaxLength - numberRoom) || wikiSlugFallback) as WikiSlug;
}

/**
 * A slug a request sends ("Getting Started" is `getting-started`): text of at most `wikiSlugInputMaxLength`
 * characters made into a slug. One that keeps nothing (only punctuation, or no Latin letters or digits) is
 * `400 wiki_slug_invalid`.
 */
export function parseWikiSlug(value: unknown, options: { field: string }): WikiSlug {
  const sent = parseText(value, { field: options.field, max: wikiSlugInputMaxLength });
  const slug = slugPart(sent, wikiSlugMaxLength);
  if (!slug) invalid("wiki_slug_invalid", options.field);
  return slug as WikiSlug;
}

/**
 * The candidates for a page's slug, in order: the base, then the base numbered ("notes", "notes-2", "notes-3", ...),
 * `count` of them from the `from`th.
 */
export function wikiSlugCandidates(base: WikiSlug, from: number, count: number): WikiSlug[] {
  return Array.from({ length: count }, (_, index) => {
    const n = from + index;
    return (n === 1 ? base : `${base}-${n}`) as WikiSlug;
  });
}
