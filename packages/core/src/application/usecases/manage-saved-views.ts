import { ApplicationError } from "../../domain/errors";
import { hasProjectRole } from "../../domain/access";
import {
  checkViewLayout,
  checkViewName,
  checkViewState,
  isViewVisibleTo,
  type SavedView,
} from "../../domain/saved-view";
import type { SavedViewUseCasePorts } from "../../ports/saved-views";
import type { Actor } from "./access-policy";

/** Who is asking: a member of the project (the access policy checked that). */
export type ViewAccess = Actor<"user" | "projectRole">;

/** The asker, and whether they may change what the whole project shares (editors and above). */
type ViewActor = { userId: string; canEditShared: boolean };

async function viewActorOf(access: ViewAccess, projectId: string): Promise<ViewActor> {
  return { userId: access.user.id, canEditShared: hasProjectRole(await access.projectRole(projectId), "editor") };
}

/** The most views one person keeps in a project, and the most the project shares. */
export const maxSavedViewsPerGroup = 50;

/** The answer when the group a view would go to (one's own: `owner`; shared: null) already holds the most. */
const viewLimitReached = (owner: string | null) =>
  new ApplicationError("saved_view_limit_reached", 409, {
    limit: owner === null ? "sharedViewsPerProject" : "ownViewsPerProject",
    max: maxSavedViewsPerGroup,
  });

export type SavedViewInput = { name?: unknown; layout?: unknown; state?: unknown; shared?: unknown };

export function listSavedViewsUseCase(input: { projectId: string; actor: ViewAccess }, ports: SavedViewUseCasePorts) {
  return ports.views.listOwnAndShared(input.projectId, input.actor.user.id);
}

/** A view of one's own, or one shared with the project (editors), last in its group. */
export async function createSavedViewUseCase(
  input: { projectId: string; actor: ViewAccess } & SavedViewInput,
  ports: SavedViewUseCasePorts,
): Promise<SavedView> {
  const actor = await viewActorOf(input.actor, input.projectId);
  const shared = input.shared === true;
  if (shared && !actor.canEditShared) throw new ApplicationError("forbidden", 403);
  const owner = shared ? null : actor.userId;
  const group = (await ports.views.listOwnAndShared(input.projectId, actor.userId)).filter(
    (view) => view.ownerUserId === owner,
  );
  if (group.length >= maxSavedViewsPerGroup) throw viewLimitReached(owner);
  const now = ports.clock.now();
  const view: SavedView = {
    id: ports.ids.create(),
    projectId: input.projectId,
    ownerUserId: owner,
    name: checkViewName(input.name),
    layout: checkViewLayout(input.layout),
    state: checkViewState(input.state),
    position: group.length + 1,
    createdByUserId: actor.userId,
    createdAt: now,
    updatedAt: now,
  };
  // Views made at once can fill the group since it was counted above: the write counts again, atomically.
  if (!(await ports.views.create(view, maxSavedViewsPerGroup))) throw viewLimitReached(owner);
  return view;
}

/**
 * Renames a view, keeps another state in it, or moves it between one's own and the shared ones. One's own: its
 * owner only. Shared: editors. Sharing one's own needs an editor; a shared one made private becomes the caller's.
 */
export async function updateSavedViewUseCase(
  input: { projectId: string; viewId: string; actor: ViewAccess } & SavedViewInput,
  ports: SavedViewUseCasePorts,
): Promise<SavedView> {
  const actor = await viewActorOf(input.actor, input.projectId);
  const view = await findChangeable(input.projectId, input.viewId, actor, ports);
  let owner = view.ownerUserId;
  let position = view.position;
  if (input.shared !== undefined && (input.shared === true) !== (view.ownerUserId === null)) {
    if (!actor.canEditShared) throw new ApplicationError("forbidden", 403);
    owner = input.shared === true ? null : actor.userId;
    const group = (await ports.views.listOwnAndShared(input.projectId, actor.userId)).filter(
      (item) => item.ownerUserId === owner,
    );
    if (group.length >= maxSavedViewsPerGroup) throw viewLimitReached(owner);
    position = group.length + 1;
  }
  const next: SavedView = {
    ...view,
    name: input.name === undefined ? view.name : checkViewName(input.name),
    layout: input.layout === undefined ? view.layout : checkViewLayout(input.layout),
    state: input.state === undefined ? view.state : checkViewState(input.state),
    ownerUserId: owner,
    position,
    updatedAt: ports.clock.now(),
  };
  // A view moved to another group is counted again with the write, as a new one is.
  const moved = owner !== view.ownerUserId;
  if (!(await ports.views.update(view.id, next, moved ? maxSavedViewsPerGroup : undefined))) {
    throw viewLimitReached(owner);
  }
  return next;
}

export async function deleteSavedViewUseCase(
  input: { projectId: string; viewId: string; actor: ViewAccess },
  ports: SavedViewUseCasePorts,
): Promise<void> {
  await findChangeable(input.projectId, input.viewId, await viewActorOf(input.actor, input.projectId), ports);
  await ports.views.delete(input.viewId);
}

/** Orders one's own views, or the shared ones (editors); `ids` must name every view of that group once. */
export async function reorderSavedViewsUseCase(
  input: { projectId: string; actor: ViewAccess; shared?: unknown; ids?: unknown },
  ports: SavedViewUseCasePorts,
): Promise<SavedView[]> {
  const actor = await viewActorOf(input.actor, input.projectId);
  const shared = input.shared === true;
  if (shared && !actor.canEditShared) throw new ApplicationError("forbidden", 403);
  const owner = shared ? null : actor.userId;
  const views = await ports.views.listOwnAndShared(input.projectId, actor.userId);
  const group = new Set(views.filter((view) => view.ownerUserId === owner).map((view) => view.id));
  const ids = Array.isArray(input.ids) ? input.ids.map(String) : [];
  if (ids.length !== group.size || new Set(ids).size !== ids.length || ids.some((id) => !group.has(id))) {
    throw new ApplicationError("view_order_invalid", 400);
  }
  await ports.views.reorder(ids);
  return ports.views.listOwnAndShared(input.projectId, actor.userId);
}

/** Someone else's own view is not found at all; a shared one is found, but changed by editors only. */
async function findChangeable(projectId: string, viewId: string, actor: ViewActor, ports: SavedViewUseCasePorts) {
  const view = await ports.views.find(viewId);
  if (!view || view.projectId !== projectId || !isViewVisibleTo(view, actor.userId)) {
    throw new ApplicationError("view_not_found", 404);
  }
  if (view.ownerUserId === null && !actor.canEditShared) throw new ApplicationError("forbidden", 403);
  return view;
}
