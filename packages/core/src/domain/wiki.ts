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
