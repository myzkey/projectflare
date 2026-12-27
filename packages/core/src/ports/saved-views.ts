import type { SavedView } from "../domain/saved-view";
import type { Clock } from "./clock";

export type SavedViewRepository = {
  /**
   * The views of the project that `userId` sees (isViewVisibleTo): their own and the shared ones (no owner), each
   * group in its order.
   */
  listOwnAndShared(projectId: string, userId: string): Promise<SavedView[]>;
  find(viewId: string): Promise<SavedView | null>;
  /**
   * Stores the view unless its group (the owner's own views in the project, or the shared ones) already holds
   * `maxPerGroup` (the use case's limit): false, storing nothing. Counted in the same atomic step as the insert, so
   * views made at once never pass the limit.
   */
  create(view: SavedView, maxPerGroup: number): Promise<boolean>;
  /**
   * Writes the fields. With `maxPerGroup` (a view moved to another group), only if the group of `fields.ownerUserId`
   * holds fewer than that, counted in the same atomic step: false, changing nothing, when it is full.
   */
  update(
    viewId: string,
    fields: Pick<SavedView, "name" | "layout" | "state" | "ownerUserId" | "position" | "updatedAt">,
    maxPerGroup?: number,
  ): Promise<boolean>;
  delete(viewId: string): Promise<void>;
  /** Positions 1…n in the order given. */
  reorder(ids: string[]): Promise<void>;
};

export type SavedViewUseCasePorts = {
  views: SavedViewRepository;
  ids: { create(): string };
  clock: Clock;
};
