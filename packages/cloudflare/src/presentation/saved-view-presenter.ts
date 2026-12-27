/**
 * How HTTP shows a saved view: core's SavedView as the JSON clients have always read (snake_case keys, which `json()`
 * turns into camelCase on the way out, as it does for every answer). The one place that knows this shape.
 */
import type { SavedView, SavedViewLayout, SavedViewState } from "@projectflare/core/domain/saved-view";

export type SavedViewJson = {
  id: string;
  project_id: string;
  owner_user_id: string | null;
  name: string;
  layout: SavedViewLayout;
  state: SavedViewState;
  position: number;
  created_by_user_id: string | null;
  created_at: string;
  updated_at: string;
};

export function presentSavedView(view: SavedView): SavedViewJson {
  return {
    id: view.id,
    project_id: view.projectId,
    owner_user_id: view.ownerUserId,
    name: view.name,
    layout: view.layout,
    state: view.state,
    position: view.position,
    created_by_user_id: view.createdByUserId,
    created_at: view.createdAt,
    updated_at: view.updatedAt,
  };
}

export function presentSavedViews(views: SavedView[]): SavedViewJson[] {
  return views.map(presentSavedView);
}
