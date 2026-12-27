import type { SavedView } from "../domain/saved-view";
import type { Clock } from "./clock";

export type SavedViewRepository = {
  /**
   * The views of the project that `userId` sees (isViewVisibleTo): their own and the shared ones (no owner), each
   * group in its order.
   */
  listOwnAndShared(projectId: string, userId: string): Promise<SavedView[]>;
  find(viewId: string): Promise<SavedView | null>;
  create(view: SavedView): Promise<void>;
  update(
    viewId: string,
    fields: Pick<SavedView, "name" | "layout" | "state" | "owner_user_id" | "position" | "updated_at">,
  ): Promise<void>;
  delete(viewId: string): Promise<void>;
  /** Positions 1…n in the order given. */
  reorder(ids: string[]): Promise<void>;
};

export type SavedViewUseCasePorts = {
  views: SavedViewRepository;
  ids: { create(): string };
  clock: Clock;
};
