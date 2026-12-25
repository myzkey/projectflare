import type { Route } from "@/shared/routing";
import type { SavedView, SavedViewLayout, SavedViewState } from "@/shared/api";

/** The query names a view keeps (the server keeps the same ones): not the page number or the open task. */
export const viewParams = [
  "filter",
  "assignee",
  "milestone",
  "category",
  "q",
  "sort",
  "dir",
  "group",
  "scale",
  "undated",
  "month",
  "week",
] as const;

export const viewStateVersion = 1;

/** The current query, as a view keeps it. */
export function viewStateOf(query: Partial<Record<string, string | null>>): SavedViewState {
  const params: Record<string, string> = {};
  for (const name of viewParams) {
    const value = query[name];
    if (value) params[name] = value;
  }
  return { version: viewStateVersion, params };
}

/** Whether a view would show the same as the current query. */
export function sameViewState(a: SavedViewState, b: SavedViewState) {
  return viewParams.every((name) => (a.params[name] ?? "") === (b.params[name] ?? ""));
}

/** Whether this version of the page can open the view (one saved by a later version cannot). */
export function canOpenView(view: SavedView) {
  return view.state.version === viewStateVersion;
}

/** The view's query string, "" for none. */
export function viewSearch(state: SavedViewState) {
  const search = new URLSearchParams();
  for (const name of viewParams) {
    const value = state.params[name];
    if (value) search.set(name, value);
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

const layoutViews = { list: "tasks", board: "board", calendar: "calendar", gantt: "plan" } as const satisfies Record<
  SavedViewLayout,
  string
>;

export function viewRoute(layout: SavedViewLayout, projectId: string): Route {
  return { view: layoutViews[layout], projectId, taskId: null };
}
