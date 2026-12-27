import { checkTextFields } from "../../domain/input-checks";
import { ApplicationError } from "../../domain/errors";
import { encodeCursor, type SearchPage, searchLimit, textQueryOf, wikiCursorKey } from "../../domain/task-query";
import {
  type WikiPage,
  type WikiPagePlace,
  type WikiPageSummary,
  type WikiRevision,
  type WikiRevisionSummary,
  type WikiSearchResult,
  type WikiSlug,
  parseWikiSlug,
  wikiRevisionsKept,
  wikiSlugCandidates,
  wikiSlugFrom,
  wikiSlugInputMaxLength,
} from "../../domain/wiki";
import { storedValue } from "../../domain/values";
import type { WikiUseCasePorts } from "../../ports/wiki";

export async function listWikiPagesUseCase(projectId: string, ports: WikiUseCasePorts): Promise<WikiPage[]> {
  return ports.wiki.listPages(projectId);
}

/** The project's pages without their bodies (the tree): a page's body is read when it is opened. */
export async function listWikiPageSummariesUseCase(
  projectId: string,
  ports: WikiUseCasePorts,
): Promise<WikiPageSummary[]> {
  return ports.wiki.listPageSummaries(projectId);
}

/**
 * The project's pages whose title or body holds `query` (all pages without one), a page of results at a time, each
 * with an excerpt of its body instead of the body. The database does the filtering.
 */
export async function searchWikiPagesUseCase(
  projectId: string,
  input: { query?: unknown; limit?: unknown; cursor?: unknown },
  ports: WikiUseCasePorts,
): Promise<SearchPage<WikiSearchResult>> {
  const limit = searchLimit(input.limit);
  const found = await ports.wiki.searchPages(projectId, {
    query: textQueryOf(input.query),
    limit: limit + 1,
    after: wikiCursorKey(input.cursor),
  });
  const items = found.slice(0, limit);
  const last = items.at(-1);
  const hasMore = found.length > limit && last !== undefined;
  return {
    items,
    hasMore,
    nextCursor: hasMore
      ? encodeCursor({ position: last.position ?? 0, updatedAt: last.updated_at, id: last.id })
      : null,
  };
}

export async function getWikiPageUseCase(pageId: string, ports: WikiUseCasePorts): Promise<WikiPage | null> {
  return ports.wiki.findPage(pageId);
}

/** A wiki page's text fields and their longest lengths. */
const wikiTextFields = { title: 500, slug: wikiSlugInputMaxLength, bodyMarkdown: 1_000_000, parentPageId: null };

export async function createWikiPageUseCase(
  input: {
    projectId: string;
    authorUserId: string;
    title?: string | null;
    slug?: string | null;
    bodyMarkdown?: string | null;
    parentPageId?: string | null;
  },
  ports: WikiUseCasePorts,
): Promise<WikiPage> {
  checkTextFields(input, wikiTextFields);
  const title = input.title?.trim() || "Untitled page";
  const parentPageId = input.parentPageId || null;
  const pages = await ports.wiki.listPagePlaces(input.projectId);
  if (parentPageId) checkParent(pages, { pageId: null, parentPageId });
  const slug = input.slug?.trim()
    ? await requireFreeSlug(input.projectId, parseWikiSlug(input.slug, { field: "slug" }), ports)
    : await freeSlugFor(input.projectId, wikiSlugFrom(title), ports);
  // A new page goes after the pages already under its parent.
  const position =
    Math.max(0, ...pages.filter((item) => item.parent_page_id === parentPageId).map((item) => item.position ?? 0)) + 1;
  const now = ports.clock.now();
  const page: WikiPage & { slug: WikiSlug } = {
    id: ports.ids.create(),
    project_id: input.projectId,
    parent_page_id: parentPageId,
    title,
    slug,
    body_markdown: input.bodyMarkdown || "",
    created_by_user_id: input.authorUserId,
    updated_by_user_id: input.authorUserId,
    created_at: now,
    updated_at: now,
    revision: 1,
    position,
  };
  const revision = {
    ...createRevision(page.id, page.body_markdown, input.authorUserId, ports, now),
    revision_number: 1,
    title,
  };

  await ports.wiki.createPage(page, revision);
  return page;
}

export async function updateWikiPageUseCase(
  pageId: string,
  input: {
    authorUserId: string;
    title?: string | null;
    slug?: string | null;
    bodyMarkdown?: string | null;
    /** Left out: the page stays where it is. null or "": at the top. */
    parentPageId?: string | null;
    /** The revision the edit started from. Without it (older clients) the edit applies to the current one. */
    expectedRevision?: number | null;
    restoredFromRevisionId?: string | null;
  },
  ports: WikiUseCasePorts,
): Promise<WikiPage> {
  checkTextFields(input, wikiTextFields);
  const existing = await ports.wiki.findPage(pageId);
  if (!existing) throw new ApplicationError("wiki_page_not_found", 404);
  const expected = input.expectedRevision ?? null;
  if (expected !== null && (!Number.isInteger(expected) || expected < 1)) {
    throw new ApplicationError("invalid_expected_revision", 400);
  }
  if (expected !== null && expected !== existing.revision) throw conflict(existing);

  const title = input.title?.trim() || existing.title;
  const bodyMarkdown = input.bodyMarkdown ?? existing.body_markdown;
  const parentPageId = input.parentPageId === undefined ? existing.parent_page_id : input.parentPageId || null;
  const moved = parentPageId !== existing.parent_page_id;
  const pages = moved ? await ports.wiki.listPagePlaces(existing.project_id) : [];
  if (moved && parentPageId) checkParent(pages, { pageId, parentPageId });
  const now = ports.clock.now();
  const patch = {
    title,
    slug: await nextSlug(existing, input.slug, ports),
    body_markdown: bodyMarkdown,
    parent_page_id: parentPageId,
    updated_by_user_id: input.authorUserId,
    updated_at: now,
  };
  // Saving without a change to the text (switching views, an autosave of the same text) makes no revision; a move
  // alone is saved without one.
  const sameText =
    patch.title === existing.title && patch.slug === existing.slug && patch.body_markdown === existing.body_markdown;
  if (sameText) {
    if (!moved) return existing;
    await ports.wiki.arrangePages(placeAmongSiblings(pages, pageId, parentPageId, null));
    return { ...existing, parent_page_id: parentPageId };
  }

  const base = existing.revision;
  const revision = {
    ...createRevision(pageId, bodyMarkdown, input.authorUserId, ports, now),
    revision_number: base + 1,
    title,
    restored_from_revision_id: input.restoredFromRevisionId ?? null,
  };
  // The repository re-checks the revision while writing: a save that lands in between still conflicts.
  if (!(await ports.wiki.updatePage(pageId, patch, revision, base))) {
    const current = await ports.wiki.findPage(pageId);
    throw conflict(current ?? existing);
  }
  // Moved along with the edit: at the end of its new place.
  if (moved) await ports.wiki.arrangePages(placeAmongSiblings(pages, pageId, parentPageId, null));
  const updated = await ports.wiki.findPage(pageId);
  if (!updated) throw new ApplicationError("wiki_page_not_found", 404);
  return updated;
}

/**
 * The slug an update gives the page: the one it has unless the request sends another (a page keeps its slug when
 * renamed, so links to it keep working). A slug another page of the project has is `409 wiki_slug_taken`.
 */
async function nextSlug(existing: WikiPage, sent: string | null | undefined, ports: WikiUseCasePorts) {
  const kept = storedValue<WikiSlug>(existing.slug);
  // Left out, blank or sent back as it is (the form sends the page's slug): kept, even one older rules made.
  if (!sent?.trim() || sent.trim() === existing.slug) return kept;
  const slug = parseWikiSlug(sent, { field: "slug" });
  if (slug === existing.slug) return kept;
  return requireFreeSlug(existing.project_id, slug, ports, existing.id);
}

/** A slug the request chose: 409 `wiki_slug_taken` when another page of the project has it. */
async function requireFreeSlug(projectId: string, slug: WikiSlug, ports: WikiUseCasePorts, exceptPageId?: string) {
  if ((await ports.wiki.takenSlugs(projectId, [slug], exceptPageId)).length) {
    throw new ApplicationError("wiki_slug_taken", 409, { field: "slug" });
  }
  return slug;
}

/** How many numbered slugs are asked about at once while looking for a free one. */
const slugCandidatesAtOnce = 20;

/** The base, numbered when taken ("notes", "notes-2", ...): the first the project's pages do not have. */
async function freeSlugFor(projectId: string, base: WikiSlug, ports: WikiUseCasePorts): Promise<WikiSlug> {
  for (let from = 1; ; from += slugCandidatesAtOnce) {
    const candidates = wikiSlugCandidates(base, from, slugCandidatesAtOnce);
    const taken = new Set(await ports.wiki.takenSlugs(projectId, candidates));
    const free = candidates.find((slug) => !taken.has(slug));
    if (free) return free;
  }
}

/** Puts an earlier revision's text back, as a new revision (history is never rewritten). */
export async function restoreWikiRevisionUseCase(
  input: { pageId: string; revisionId: string; authorUserId: string; expectedRevision?: number | null },
  ports: WikiUseCasePorts,
): Promise<WikiPage> {
  const revision = await ports.wiki.findRevision(input.pageId, input.revisionId);
  if (!revision) throw new ApplicationError("wiki_revision_not_found", 404);
  return updateWikiPageUseCase(
    input.pageId,
    {
      authorUserId: input.authorUserId,
      title: revision.title ?? undefined,
      bodyMarkdown: revision.body_markdown,
      expectedRevision: input.expectedRevision,
      restoredFromRevisionId: revision.id,
    },
    ports,
  );
}

export async function getWikiRevisionUseCase(pageId: string, revisionId: string, ports: WikiUseCasePorts) {
  const revision = await ports.wiki.findRevision(pageId, revisionId);
  if (!revision) throw new ApplicationError("wiki_revision_not_found", 404);
  return revision;
}

/** 409 with what the client needs to keep its edit and show what changed. */
function conflict(current: WikiPage) {
  return new ApplicationError("wiki_revision_conflict", 409, {
    currentRevision: current.revision,
    current: {
      title: current.title,
      bodyMarkdown: current.body_markdown,
      updatedAt: current.updated_at,
      updatedByUserId: current.updated_by_user_id,
    },
  });
}

/** The page's history, newest first, without bodies (a revision's body is read with getWikiRevisionUseCase). */
export async function listWikiRevisionsUseCase(
  pageId: string,
  ports: WikiUseCasePorts,
): Promise<WikiRevisionSummary[]> {
  return ports.wiki.listRevisions(pageId, wikiRevisionsKept);
}

function createRevision(
  pageId: string,
  bodyMarkdown: string,
  authorUserId: string,
  ports: WikiUseCasePorts,
  now: string,
): WikiRevision {
  return {
    id: ports.ids.create(),
    wiki_page_id: pageId,
    body_markdown: bodyMarkdown,
    author_user_id: authorUserId,
    created_at: now,
  };
}

/**
 * Puts a page under another page of its project, or at the top (null), before one of the pages there (or at the
 * end), keeping its text and revisions. Pages under it move with it.
 */
export async function moveWikiPageUseCase(
  input: { pageId: string; parentPageId?: string | null; beforePageId?: string | null },
  ports: WikiUseCasePorts,
): Promise<WikiPage> {
  const page = await ports.wiki.findPage(input.pageId);
  if (!page) throw new ApplicationError("wiki_page_not_found", 404);
  const parentPageId = input.parentPageId || null;
  const beforePageId = input.beforePageId || null;
  const pages = await ports.wiki.listPagePlaces(page.project_id);
  if (parentPageId) checkParent(pages, { pageId: page.id, parentPageId });
  if (beforePageId) {
    const before = pages.find((item) => item.id === beforePageId);
    if (!before || before.id === page.id || (before.parent_page_id ?? null) !== parentPageId) {
      throw new ApplicationError("wiki_before_page_not_sibling", 400);
    }
  }
  const arranged = placeAmongSiblings(pages, page.id, parentPageId, beforePageId);
  await ports.wiki.arrangePages(arranged);
  const position = arranged.find((item) => item.id === page.id)?.position ?? page.position;
  return { ...page, parent_page_id: parentPageId, position };
}

/**
 * The pages under `parentPageId` numbered 1, 2, … in their order, with the page put before `beforePageId` (or at the
 * end).
 */
function placeAmongSiblings(
  pages: WikiPagePlace[],
  pageId: string,
  parentPageId: string | null,
  beforePageId: string | null,
) {
  const siblings = pages.filter((item) => (item.parent_page_id ?? null) === parentPageId && item.id !== pageId);
  const at = beforePageId ? siblings.findIndex((item) => item.id === beforePageId) : -1;
  const ids = siblings.map((item) => item.id);
  ids.splice(at < 0 ? ids.length : at, 0, pageId);
  return ids.map((id, index) => ({ id, parent_page_id: parentPageId, position: index + 1 }));
}

/** A page's new parent must be a page of the same project, and neither the page itself nor one under it. */
function checkParent(pages: WikiPagePlace[], input: { pageId: string | null; parentPageId: string }) {
  const byId = new Map(pages.map((page) => [page.id, page]));
  if (!byId.has(input.parentPageId)) throw new ApplicationError("wiki_parent_not_found", 400);
  if (!input.pageId) return;
  // Up from the new parent: reaching the page itself would make a loop.
  const seen = new Set<string>();
  for (let id: string | null = input.parentPageId; id && !seen.has(id); id = byId.get(id)?.parent_page_id ?? null) {
    if (id === input.pageId) throw new ApplicationError("wiki_parent_loop", 400);
    seen.add(id);
  }
}
