import { ApplicationError } from "../../domain/errors";
import { checkViewLayout, checkViewName, checkViewState, type SavedView } from "../../domain/saved-view";
import type { SavedViewUseCasePorts } from "../../ports/saved-views";

/**
 * Who is asking: a member of the project (the route checked that), and whether they may change what the whole
 * project shares (editors and above).
 */
export type ViewActor = { userId: string; canEditShared: boolean };

/** The most views one person keeps in a project, and the most the project shares. */
export const maxSavedViewsPerGroup = 50;

export type SavedViewInput = { name?: unknown; layout?: unknown; state?: unknown; shared?: unknown };

export function listSavedViewsUseCase(input: { projectId: string; actor: ViewActor }, ports: SavedViewUseCasePorts) {
  return ports.views.list(input.projectId, input.actor.userId);
}

/** A view of one's own, or one shared with the project (editors), last in its group. */
export async function createSavedViewUseCase(
  input: { projectId: string; actor: ViewActor } & SavedViewInput,
  ports: SavedViewUseCasePorts,
): Promise<SavedView> {
  const shared = input.shared === true;
  if (shared && !input.actor.canEditShared) throw new ApplicationError("forbidden", 403);
  const owner = shared ? null : input.actor.userId;
  const group = (await ports.views.list(input.projectId, input.actor.userId)).filter(
    (view) => view.owner_user_id === owner,
  );
  if (group.length >= maxSavedViewsPerGroup) {
    throw new ApplicationError("saved_view_limit_reached", 409, {
      limit: shared ? "sharedViewsPerProject" : "ownViewsPerProject",
      max: maxSavedViewsPerGroup,
    });
  }
  const now = ports.clock.now();
  const view: SavedView = {
    id: ports.ids.create(),
    project_id: input.projectId,
    owner_user_id: owner,
    name: checkViewName(input.name),
    layout: checkViewLayout(input.layout),
    state: checkViewState(input.state),
    position: group.length + 1,
    created_by_user_id: input.actor.userId,
    created_at: now,
    updated_at: now,
  };
  await ports.views.create(view);
  return view;
}

/**
 * Renames a view, keeps another state in it, or moves it between one's own and the shared ones. One's own: its
 * owner only. Shared: editors. Sharing one's own needs an editor; a shared one made private becomes the caller's.
 */
export async function updateSavedViewUseCase(
  input: { projectId: string; viewId: string; actor: ViewActor } & SavedViewInput,
  ports: SavedViewUseCasePorts,
): Promise<SavedView> {
  const view = await findChangeable(input.projectId, input.viewId, input.actor, ports);
  let owner = view.owner_user_id;
  let position = view.position;
  if (input.shared !== undefined && (input.shared === true) !== (view.owner_user_id === null)) {
    if (!input.actor.canEditShared) throw new ApplicationError("forbidden", 403);
    owner = input.shared === true ? null : input.actor.userId;
    const group = (await ports.views.list(input.projectId, input.actor.userId)).filter(
      (item) => item.owner_user_id === owner,
    );
    if (group.length >= maxSavedViewsPerGroup) {
      throw new ApplicationError("saved_view_limit_reached", 409, {
        limit: owner === null ? "sharedViewsPerProject" : "ownViewsPerProject",
        max: maxSavedViewsPerGroup,
      });
    }
    position = group.length + 1;
  }
  const next: SavedView = {
    ...view,
    name: input.name === undefined ? view.name : checkViewName(input.name),
    layout: input.layout === undefined ? view.layout : checkViewLayout(input.layout),
    state: input.state === undefined ? view.state : checkViewState(input.state),
    owner_user_id: owner,
    position,
    updated_at: ports.clock.now(),
  };
  await ports.views.update(view.id, next);
  return next;
}

export async function deleteSavedViewUseCase(
  input: { projectId: string; viewId: string; actor: ViewActor },
  ports: SavedViewUseCasePorts,
): Promise<void> {
  await findChangeable(input.projectId, input.viewId, input.actor, ports);
  await ports.views.delete(input.viewId);
}

/** Orders one's own views, or the shared ones (editors); `ids` must name every view of that group once. */
export async function reorderSavedViewsUseCase(
  input: { projectId: string; actor: ViewActor; shared?: unknown; ids?: unknown },
  ports: SavedViewUseCasePorts,
): Promise<SavedView[]> {
  const shared = input.shared === true;
  if (shared && !input.actor.canEditShared) throw new ApplicationError("forbidden", 403);
  const owner = shared ? null : input.actor.userId;
  const views = await ports.views.list(input.projectId, input.actor.userId);
  const group = new Set(views.filter((view) => view.owner_user_id === owner).map((view) => view.id));
  const ids = Array.isArray(input.ids) ? input.ids.map(String) : [];
  if (ids.length !== group.size || new Set(ids).size !== ids.length || ids.some((id) => !group.has(id))) {
    throw new ApplicationError("view_order_invalid", 400);
  }
  await ports.views.reorder(ids);
  return ports.views.list(input.projectId, input.actor.userId);
}

/** Someone else's own view is not found at all; a shared one is found, but changed by editors only. */
async function findChangeable(projectId: string, viewId: string, actor: ViewActor, ports: SavedViewUseCasePorts) {
  const view = await ports.views.find(viewId);
  if (!view || view.project_id !== projectId || (view.owner_user_id !== null && view.owner_user_id !== actor.userId)) {
    throw new ApplicationError("view_not_found", 404);
  }
  if (view.owner_user_id === null && !actor.canEditShared) throw new ApplicationError("forbidden", 403);
  return view;
}
