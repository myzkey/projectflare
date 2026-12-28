/**
 * How HTTP and MCP show wiki pages and their revisions: core's WikiPage, WikiPageSummary, WikiTreePage,
 * WikiSearchResult, WikiRevision and WikiRevisionSummary as the JSON clients have always read (snake_case keys). The one place that
 * knows this shape. MCP sends these keys as they are; HTTP's `json()` turns every key into camelCase on the way out,
 * as it does for every answer.
 */
import type {
  WikiPage,
  WikiPageSummary,
  WikiRevision,
  WikiRevisionSummary,
  WikiSearchResult,
  WikiTreePage,
} from "@projectflare/core/domain/wiki";

/** A page without its body as JSON. A field the page does not carry (its place, in the demo) is left out. */
export type WikiPageSummaryJson = {
  id: string;
  project_id: string;
  parent_page_id: string | null;
  title: string;
  slug: string;
  created_by_user_id: string | null;
  updated_by_user_id: string | null;
  created_at: string;
  updated_at: string;
  revision: number;
  position?: number;
};

/** A page in the list of a project's pages (the tree). */
export type WikiTreePageJson = { id: string; parent_page_id: string | null; title: string; revision: number };

export type WikiPageJson = WikiPageSummaryJson & { body_markdown: string };

export type WikiSearchResultJson = WikiPageSummaryJson & { excerpt: string };

/** A revision without its body as JSON; what a read did not give (in the demo) is left out. */
export type WikiRevisionSummaryJson = {
  id: string;
  wiki_page_id: string;
  author_user_id: string | null;
  created_at: string;
  revision_number?: number | null;
  title?: string | null;
  restored_from_revision_id?: string | null;
  author_name?: string | null;
};

export type WikiRevisionJson = WikiRevisionSummaryJson & { body_markdown: string };

/** Only the keys whose value is defined: a field the entity does not carry is not in the JSON. */
function defined<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, field]) => field !== undefined)) as T;
}

/** The page's fields in the order its columns come, the body (when there is one) after the slug. */
function pageJson(page: WikiPageSummary & { bodyMarkdown?: string }) {
  return defined({
    id: page.id,
    project_id: page.projectId,
    parent_page_id: page.parentPageId,
    title: page.title,
    slug: page.slug as string,
    body_markdown: page.bodyMarkdown,
    created_by_user_id: page.createdByUserId,
    updated_by_user_id: page.updatedByUserId,
    created_at: page.createdAt,
    updated_at: page.updatedAt,
    revision: page.revision,
    position: page.position,
  });
}

export function presentWikiPage(page: WikiPage): WikiPageJson {
  return pageJson(page) as WikiPageJson;
}

export function presentWikiPageSummary(page: WikiPageSummary): WikiPageSummaryJson {
  // A page with its body passed here still shows without it.
  const { body_markdown: _body, ...summary } = pageJson({ ...page, bodyMarkdown: undefined });
  return summary;
}

export function presentWikiTree(pages: WikiTreePage[]): WikiTreePageJson[] {
  return pages.map((page) => ({
    id: page.id,
    parent_page_id: page.parentPageId,
    title: page.title,
    revision: page.revision,
  }));
}

export function presentWikiSearchResult(result: WikiSearchResult): WikiSearchResultJson {
  return { ...presentWikiPageSummary(result), excerpt: result.excerpt };
}

export function presentWikiSearchResults(results: WikiSearchResult[]): WikiSearchResultJson[] {
  return results.map(presentWikiSearchResult);
}

export function presentWikiRevisionSummary(revision: WikiRevisionSummary): WikiRevisionSummaryJson {
  return defined({
    id: revision.id,
    wiki_page_id: revision.pageId,
    author_user_id: revision.authorUserId,
    created_at: revision.createdAt,
    revision_number: revision.revisionNumber,
    title: revision.title,
    restored_from_revision_id: revision.restoredFromRevisionId,
    author_name: revision.authorName,
  });
}

export function presentWikiRevisionSummaries(revisions: WikiRevisionSummary[]): WikiRevisionSummaryJson[] {
  return revisions.map(presentWikiRevisionSummary);
}

export function presentWikiRevision(revision: WikiRevision): WikiRevisionJson {
  return { ...presentWikiRevisionSummary(revision), body_markdown: revision.bodyMarkdown };
}
