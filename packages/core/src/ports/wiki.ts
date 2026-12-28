import type { WikiSearch } from "../domain/task-query";
import type {
  WikiPage,
  WikiPagePlace,
  WikiRevision,
  WikiRevisionSummary,
  WikiSearchResult,
  WikiTreePage,
  WikiSlug,
} from "../domain/wiki";
import type { Clock } from "./clock";

export type WikiRepository = {
  /**
   * The project's pages as the tree lists them (id, parent, title, revision), in the tree's order (position, then
   * the most recently edited first, then id). No list of pages reads their bodies: a page is read with findPage.
   */
  listPageTree(projectId: string): Promise<WikiTreePage[]>;
  /** The project's pages' ids, parents and places only, in the same order. */
  listPagePlaces(projectId: string): Promise<WikiPagePlace[]>;
  /** The project's pages that match, in the same order, each with the first 200 characters of its body. */
  searchPages(projectId: string, search: WikiSearch): Promise<WikiSearchResult[]>;
  findPage(pageId: string): Promise<WikiPage | null>;
  /** Which of these slugs pages of the project already have (but the page `exceptPageId`). */
  takenSlugs(projectId: string, slugs: WikiSlug[], exceptPageId?: string): Promise<string[]>;
  /**
   * Stores the page as given (its times too): its slug was chosen by the use case (manage-wiki.ts). Storing nothing,
   * returns "slug_taken" when another page of the project has that slug (one made since the use case asked
   * `takenSlugs`), and "limit_reached" when the project already holds `maxPages` pages. The count and the insert are
   * one atomic step, so pages made at the same time never take a project past `maxPages`; the limit itself is the
   * use case's (`maxWikiPagesPerProject`).
   */
  createPage(
    page: WikiPage,
    revision: WikiRevision,
    maxPages: number,
  ): Promise<"created" | "slug_taken" | "limit_reached">;
  /**
   * Saves the change only if the page is still at `baseRevision` (and records `revision` as baseRevision + 1).
   * Changing nothing, returns "stale" when someone saved first, "slug_taken" when another page of the project has
   * taken the patch's slug since the use case asked `takenSlugs`. Then deletes the page's oldest revisions past
   * `wikiRevisionsKept` or `wikiRevisionCharactersKept` (the newest is always kept).
   */
  updatePage(
    pageId: string,
    patch: WikiPageUpdatePatch,
    revision: WikiRevision,
    baseRevision: number,
  ): Promise<"saved" | "stale" | "slug_taken">;
  /**
   * Sets pages' parents and places (e.g. a moved page and its new siblings, numbered in order). Their text and
   * revisions are not changed.
   */
  arrangePages(pages: Array<{ id: string; parentPageId: string | null; position: number }>): Promise<void>;
  /** The page's newest `limit` revisions, newest first, without their bodies. */
  listRevisions(pageId: string, limit: number): Promise<WikiRevisionSummary[]>;
  findRevision(pageId: string, revisionId: string): Promise<WikiRevision | null>;
};

export type WikiPageUpdatePatch = {
  title: string;
  slug: WikiSlug;
  bodyMarkdown: string;
  parentPageId: string | null;
  updatedByUserId: string | null;
  /** The use case's clock time of the change (the new revision's `createdAt` too). */
  updatedAt: string;
};

export type WikiUseCasePorts = {
  ids: {
    create(): string;
  };
  clock: Clock;
  wiki: WikiRepository;
};
