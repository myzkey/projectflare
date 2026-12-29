import { listLimit } from "../../domain/values";
import { checkTextFields } from "../../domain/input-checks";
import { ApplicationError } from "../../domain/errors";
import { encodeCursor, type SearchPage, searchLimits, textQueryOf, wikiCursorKey } from "../../domain/task-query";
import {
  type WikiPage,
  type WikiPagePlace,
  type WikiRevision,
  type WikiRevisionSummary,
  type WikiSearchResult,
  type WikiSlug,
  type WikiTreePage,
  maxWikiPagesPerProject,
  parseWikiSlug,
  wikiRevisionsKept,
  wikiSlugCandidates,
  wikiSlugFrom,
  wikiSlugInputMaxLength,
  wikiPageLimitReached,
} from "../../domain/wiki";
import type { WikiUseCasePorts } from "../../ports/wiki";

/**
 * The project's pages as the tree lists them (id, parent, title, revision): the rest of a page, its body too, is
 * read when it is opened (getWikiPageUseCase).
 */
export async function listWikiPageTreeUseCase(projectId: string, ports: WikiUseCasePorts): Promise<WikiTreePage[]> {
  return ports.wiki.listPageTree(projectId);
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
  const limit = listLimit(input.limit, searchLimits.default, searchLimits.max);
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
    nextCursor: hasMore ? encodeCursor({ position: last.position ?? 0, updatedAt: last.updatedAt, id: last.id }) : null,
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
  // A project that holds `maxWikiPagesPerProject` pages takes no more; one that holds more from before keeps them.
  if (pages.length >= maxWikiPagesPerProject) throw wikiPageLimitReached();
  if (parentPageId) checkParent(pages, { pageId: null, parentPageId });
  const chosenSlug = input.slug?.trim() ? parseWikiSlug(input.slug, { field: "slug" }) : null;
  const slug = chosenSlug
    ? await requireFreeSlug(input.projectId, chosenSlug, ports)
    : await freeSlugFor(input.projectId, wikiSlugFrom(title), ports);
  // A new page goes after the pages already under its parent.
  const position =
    Math.max(0, ...pages.filter((item) => item.parentPageId === parentPageId).map((item) => item.position ?? 0)) + 1;
  const now = ports.clock.now();
  let page: WikiPage = {
    id: ports.ids.create(),
    projectId: input.projectId,
    parentPageId,
    title,
    slug,
    bodyMarkdown: input.bodyMarkdown || "",
    createdByUserId: input.authorUserId,
    updatedByUserId: input.authorUserId,
    createdAt: now,
    updatedAt: now,
    revision: 1,
    position,
  };
  const revision = {
    ...createRevision(page.id, page.bodyMarkdown, input.authorUserId, ports, now),
    revisionNumber: 1,
    title,
  };

  // Another page took the slug since it was checked (two pages made at once). One the request chose is
  // `409 wiki_slug_taken`, as the check above; one made from the title moves on to the next free number. Pages made
  // at once can also fill the project since it was counted above: the write counts again, atomically.
  for (let attempt = 1; ; attempt++) {
    const created = await ports.wiki.createPage(page, revision, maxWikiPagesPerProject);
    if (created === "created") return page;
    if (created === "limit_reached") throw wikiPageLimitReached();
    if (chosenSlug || attempt >= slugAttempts) throw slugTaken();
    page = { ...page, slug: await freeSlugFor(input.projectId, wikiSlugFrom(title), ports) };
  }
}

/** How many times a page made at the same time as others tries a free slug made from its title. */
const slugAttempts = 5;

const slugTaken = () => new ApplicationError("wiki_slug_taken", 409, { field: "slug" });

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
  const bodyMarkdown = input.bodyMarkdown ?? existing.bodyMarkdown;
  const parentPageId = input.parentPageId === undefined ? existing.parentPageId : input.parentPageId || null;
  const moved = parentPageId !== existing.parentPageId;
  const pages = moved ? await ports.wiki.listPagePlaces(existing.projectId) : [];
  if (moved && parentPageId) checkParent(pages, { pageId, parentPageId });
  const now = ports.clock.now();
  const patch = {
    title,
    slug: await nextSlug(existing, input.slug, ports),
    bodyMarkdown,
    parentPageId,
    updatedByUserId: input.authorUserId,
    updatedAt: now,
  };
  // Saving without a change to the text (switching views, an autosave of the same text) makes no revision; a move
  // alone is saved without one.
  const sameText =
    patch.title === existing.title && patch.slug === existing.slug && patch.bodyMarkdown === existing.bodyMarkdown;
  if (sameText) {
    if (!moved) return existing;
    await ports.wiki.arrangePages(placeAmongSiblings(pages, pageId, parentPageId, null));
    return { ...existing, parentPageId };
  }

  const base = existing.revision;
  const revision = {
    ...createRevision(pageId, bodyMarkdown, input.authorUserId, ports, now),
    revisionNumber: base + 1,
    title,
    restoredFromRevisionId: input.restoredFromRevisionId ?? null,
  };
  // The repository re-checks the revision while writing: a save that lands in between still conflicts; a slug another
  // page took in between is refused as the check in nextSlug refuses it.
  const saved = await ports.wiki.updatePage(pageId, patch, revision, base);
  if (saved === "slug_taken") throw slugTaken();
  if (saved === "stale") {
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
  const kept = existing.slug;
  // Left out, blank or sent back as it is (the form sends the page's slug): kept, even one older rules made.
  if (!sent?.trim() || sent.trim() === existing.slug) return kept;
  const slug = parseWikiSlug(sent, { field: "slug" });
  if (slug === existing.slug) return kept;
  return requireFreeSlug(existing.projectId, slug, ports, existing.id);
}

/** A slug the request chose: 409 `wiki_slug_taken` when another page of the project has it. */
async function requireFreeSlug(projectId: string, slug: WikiSlug, ports: WikiUseCasePorts, exceptPageId?: string) {
  if ((await ports.wiki.takenSlugs(projectId, [slug], exceptPageId)).length) throw slugTaken();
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
      bodyMarkdown: revision.bodyMarkdown,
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
      bodyMarkdown: current.bodyMarkdown,
      updatedAt: current.updatedAt,
      updatedByUserId: current.updatedByUserId,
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
    pageId,
    bodyMarkdown,
    authorUserId,
    createdAt: now,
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
  const pages = await ports.wiki.listPagePlaces(page.projectId);
  if (parentPageId) checkParent(pages, { pageId: page.id, parentPageId });
  if (beforePageId) {
    const before = pages.find((item) => item.id === beforePageId);
    if (!before || before.id === page.id || (before.parentPageId ?? null) !== parentPageId) {
      throw new ApplicationError("wiki_before_page_not_sibling", 400);
    }
  }
  const arranged = placeAmongSiblings(pages, page.id, parentPageId, beforePageId);
  await ports.wiki.arrangePages(arranged);
  const position = arranged.find((item) => item.id === page.id)?.position ?? page.position;
  return { ...page, parentPageId, position };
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
  const siblings = pages.filter((item) => (item.parentPageId ?? null) === parentPageId && item.id !== pageId);
  const at = beforePageId ? siblings.findIndex((item) => item.id === beforePageId) : -1;
  const ids = siblings.map((item) => item.id);
  ids.splice(at < 0 ? ids.length : at, 0, pageId);
  return ids.map((id, index) => ({ id, parentPageId, position: index + 1 }));
}

/** A page's new parent must be a page of the same project, and neither the page itself nor one under it. */
function checkParent(pages: WikiPagePlace[], input: { pageId: string | null; parentPageId: string }) {
  const byId = new Map(pages.map((page) => [page.id, page]));
  if (!byId.has(input.parentPageId)) throw new ApplicationError("wiki_parent_not_found", 400);
  if (!input.pageId) return;
  // Up from the new parent: reaching the page itself would make a loop.
  const seen = new Set<string>();
  for (let id: string | null = input.parentPageId; id && !seen.has(id); id = byId.get(id)?.parentPageId ?? null) {
    if (id === input.pageId) throw new ApplicationError("wiki_parent_loop", 400);
    seen.add(id);
  }
}
