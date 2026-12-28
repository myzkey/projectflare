/**
 * A wiki page's and its revisions' rows and core's WikiPage and WikiRevision entities, both ways, for D1 and
 * PostgreSQL alike (the same columns): the one place that knows `wiki_pages`' and `wiki_revisions`' columns
 * (snake_case, numbers PostgreSQL may give as text).
 */
import type {
  WikiPage,
  WikiPagePlace,
  WikiPageSummary,
  WikiRevision,
  WikiRevisionSummary,
  WikiSearchResult,
  WikiSlug,
  WikiTreePage,
} from "@projectflare/core/domain/wiki";
import { storedValue } from "@projectflare/core/domain/values";
import type { WikiPageUpdatePatch } from "@projectflare/core/ports/wiki";
import type { Insertable, Updateable } from "kysely";
import { type Database, sqlTimestamp } from "../database";

type WikiPageColumns = Database["wiki_pages"];
type WikiRevisionColumns = Database["wiki_revisions"];

/** A page's columns as a read selects them. */
export const wikiPageColumns = [
  "id",
  "project_id",
  "parent_page_id",
  "title",
  "slug",
  "body_markdown",
  "created_by_user_id",
  "updated_by_user_id",
  "created_at",
  "updated_at",
  "revision",
  "position",
] as const;

/** The same without the body (the tree, a search). */
export const wikiPageSummaryColumns = wikiPageColumns.filter(
  (column): column is Exclude<(typeof wikiPageColumns)[number], "body_markdown"> => column !== "body_markdown",
);

/** A page without its body as a read gives it. */
type WikiPageSummaryRow = {
  id: string;
  project_id: string;
  parent_page_id: string | null;
  title: string;
  slug: string;
  created_by_user_id: string | null;
  updated_by_user_id: string | null;
  created_at: string;
  updated_at: string;
  revision: number | string;
  position?: number | string | null;
};

export type WikiPageRow = WikiPageSummaryRow & { body_markdown: string };

export type WikiSearchResultRow = WikiPageSummaryRow & { excerpt: string };

/** The columns `listPageTree` reads: what the list of a project's pages shows. */
export const wikiTreePageColumns = ["id", "parent_page_id", "title", "revision"] as const;

/** A page as `listPageTree` reads it. */
export type WikiTreePageRow = { id: string; parent_page_id: string | null; title: string; revision: number | string };

/** A page's place as `listPagePlaces` reads it. */
export type WikiPagePlaceRow = { id: string; parent_page_id: string | null; position?: number | string | null };

function positionOf(value: number | string | null | undefined): number | undefined {
  return value === undefined || value === null ? undefined : Number(value);
}

function wikiPageSummaryFromRow(row: WikiPageSummaryRow): WikiPageSummary {
  return {
    id: row.id,
    projectId: row.project_id,
    parentPageId: row.parent_page_id,
    title: row.title,
    // Checked when it was written (or kept as older rules made it): read back as it is.
    slug: storedValue<WikiSlug>(row.slug),
    createdByUserId: row.created_by_user_id,
    updatedByUserId: row.updated_by_user_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    revision: Number(row.revision),
    ...(positionOf(row.position) === undefined ? {} : { position: positionOf(row.position) }),
  };
}

export function wikiPageFromRow(row: WikiPageRow): WikiPage {
  return { ...wikiPageSummaryFromRow(row), bodyMarkdown: row.body_markdown };
}

export function wikiSearchResultFromRow(row: WikiSearchResultRow): WikiSearchResult {
  return { ...wikiPageSummaryFromRow(row), excerpt: row.excerpt };
}

export function wikiTreePageFromRow(row: WikiTreePageRow): WikiTreePage {
  return { id: row.id, parentPageId: row.parent_page_id, title: row.title, revision: Number(row.revision) };
}

export function wikiPagePlaceFromRow(row: WikiPagePlaceRow): WikiPagePlace {
  return { id: row.id, parentPageId: row.parent_page_id, position: positionOf(row.position) };
}

/** A new page's columns (a page made without a place is put first). */
export function wikiPageToRow(page: WikiPage): Insertable<WikiPageColumns> {
  return {
    id: page.id,
    project_id: page.projectId,
    parent_page_id: page.parentPageId,
    title: page.title,
    slug: page.slug,
    body_markdown: page.bodyMarkdown,
    created_by_user_id: page.createdByUserId,
    updated_by_user_id: page.updatedByUserId,
    position: page.position ?? 0,
    created_at: sqlTimestamp(page.createdAt),
    updated_at: sqlTimestamp(page.updatedAt),
  };
}

/** The columns an update writes (the revision counter is raised by the update itself). */
export function wikiPagePatchToRow(patch: WikiPageUpdatePatch): Updateable<WikiPageColumns> {
  return {
    title: patch.title,
    slug: patch.slug,
    body_markdown: patch.bodyMarkdown,
    parent_page_id: patch.parentPageId,
    updated_by_user_id: patch.updatedByUserId,
    updated_at: sqlTimestamp(patch.updatedAt),
  };
}

/** A page's new parent and place. */
export function wikiPagePlaceToRow(place: { parentPageId: string | null; position: number }) {
  return { parent_page_id: place.parentPageId, position: place.position } satisfies Updateable<WikiPageColumns>;
}

/** A revision without its body as a read gives it, with its author's name joined. */
export type WikiRevisionSummaryRow = {
  id: string;
  wiki_page_id: string;
  author_user_id: string | null;
  author_name?: string | null;
  created_at: string;
  revision_number?: number | string | null;
  title?: string | null;
  restored_from_revision_id?: string | null;
};

export type WikiRevisionRow = WikiRevisionSummaryRow & { body_markdown: string };

export function wikiRevisionSummaryFromRow(row: WikiRevisionSummaryRow): WikiRevisionSummary {
  return {
    id: row.id,
    pageId: row.wiki_page_id,
    authorUserId: row.author_user_id,
    createdAt: row.created_at,
    // Older revisions have no number or title: null, as stored.
    revisionNumber:
      row.revision_number === undefined || row.revision_number === null ? null : Number(row.revision_number),
    title: row.title ?? null,
    restoredFromRevisionId: row.restored_from_revision_id ?? null,
    authorName: row.author_name ?? null,
  };
}

export function wikiRevisionFromRow(row: WikiRevisionRow): WikiRevision {
  return { ...wikiRevisionSummaryFromRow(row), bodyMarkdown: row.body_markdown };
}

/**
 * A new revision's columns. Its number is the one the page's write gives it (1 for a new page, the revision the
 * update started from + 1); its title the one it carries, else the page's.
 */
export function wikiRevisionToRow(
  revision: WikiRevision,
  write: { revisionNumber: number; title: string },
): Insertable<WikiRevisionColumns> & { created_at: string } {
  return {
    id: revision.id,
    wiki_page_id: revision.pageId,
    body_markdown: revision.bodyMarkdown,
    author_user_id: revision.authorUserId,
    revision_number: write.revisionNumber,
    title: revision.title ?? write.title,
    restored_from_revision_id: revision.restoredFromRevisionId ?? null,
    created_at: sqlTimestamp(revision.createdAt),
  };
}
