import type { WikiSearch } from "../domain/task-query";
import type {
  WikiPage,
  WikiPagePlace,
  WikiPageSummary,
  WikiRevision,
  WikiRevisionSummary,
  WikiSearchResult,
  WikiSlug,
} from "../domain/wiki";
import type { Clock } from "./clock";

export type WikiRepository = {
  listPages(projectId: string): Promise<WikiPage[]>;
  /** The project's pages without their bodies, in the same order. */
  listPageSummaries(projectId: string): Promise<WikiPageSummary[]>;
  /** The project's pages' ids, parents and places only, in the same order. */
  listPagePlaces(projectId: string): Promise<WikiPagePlace[]>;
  /** The project's pages that match, in the same order, each with the first 200 characters of its body. */
  searchPages(projectId: string, search: WikiSearch): Promise<WikiSearchResult[]>;
  findPage(pageId: string): Promise<WikiPage | null>;
  /** Which of these slugs pages of the project already have (but the page `exceptPageId`). */
  takenSlugs(projectId: string, slugs: WikiSlug[], exceptPageId?: string): Promise<string[]>;
  /** Stores the page as given (its times too): its slug was chosen by the use case (manage-wiki.ts). */
  createPage(page: WikiPage & { slug: WikiSlug }, revision: WikiRevision): Promise<void>;
  /**
   * Saves the change only if the page is still at `baseRevision` (and records `revision` as baseRevision + 1).
   * Returns false, changing nothing, when someone saved first. Then deletes the page's oldest revisions past
   * `wikiRevisionsKept` or `wikiRevisionCharactersKept` (the newest is always kept).
   */
  updatePage(
    pageId: string,
    patch: WikiPageUpdatePatch,
    revision: WikiRevision,
    baseRevision: number,
  ): Promise<boolean>;
  /**
   * Sets pages' parents and places (e.g. a moved page and its new siblings, numbered in order). Their text and
   * revisions are not changed.
   */
  arrangePages(pages: Array<{ id: string; parent_page_id: string | null; position: number }>): Promise<void>;
  /** The page's newest `limit` revisions, newest first, without their bodies. */
  listRevisions(pageId: string, limit: number): Promise<WikiRevisionSummary[]>;
  findRevision(pageId: string, revisionId: string): Promise<WikiRevision | null>;
};

export type WikiPageUpdatePatch = {
  title: string;
  slug: WikiSlug;
  body_markdown: string;
  parent_page_id: string | null;
  updated_by_user_id: string | null;
  /** The use case's clock time of the change (the new revision's `created_at` too). */
  updated_at: string;
};

export type WikiUseCasePorts = {
  ids: {
    create(): string;
  };
  clock: Clock;
  wiki: WikiRepository;
};
