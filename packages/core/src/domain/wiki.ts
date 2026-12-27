import { type Brand, invalid, parseText } from "./values";

export type WikiPage = {
  id: string;
  project_id: string;
  parent_page_id: string | null;
  title: string;
  slug: string;
  body_markdown: string;
  created_by_user_id: string | null;
  updated_by_user_id: string | null;
  created_at: string;
  updated_at: string;
  /** Increases with every saved change; updates name the revision they started from. */
  revision: number;
  /** Its place among the pages under the same parent: smaller first; equal ones, the most recently edited first. */
  position?: number;
};

/** A page without its body: what a list of pages (the tree) needs. */
export type WikiPageSummary = Omit<WikiPage, "body_markdown">;

/** A page's place in the tree: what creating, moving and re-parenting pages need (never the body). */
export type WikiPagePlace = Pick<WikiPage, "id" | "parent_page_id" | "position">;

/** A page found by a search: its summary and the start of its body. */
export type WikiSearchResult = WikiPageSummary & { excerpt: string };

export type WikiRevision = {
  id: string;
  wiki_page_id: string;
  body_markdown: string;
  author_user_id: string | null;
  author_name?: string | null;
  created_at: string;
  revision_number?: number | null;
  title?: string | null;
  restored_from_revision_id?: string | null;
};

/** A revision in a page's history list: everything but its body, which is read one revision at a time. */
export type WikiRevisionSummary = Omit<WikiRevision, "body_markdown">;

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
