import { useSyncExternalStore } from "react";
import type { AppTab } from "./tab-icon";

/** A page of the app: the sidebar pages, plus the detail page of one task. */
export type View = AppTab | "task";

export type Route = {
  view: View;
  /** The project in the path; null on the projects list, or on "/" before a project is picked. */
  projectId: string | null;
  taskId: string | null;
};

const segments: Record<Exclude<View, "projects" | "overview" | "task">, string> = {
  tasks: "tasks",
  board: "board",
  plan: "gantt",
  wiki: "wiki",
  integrations: "integrations",
  plugins: "plugins",
};
const viewBySegment = new Map(Object.entries(segments).map(([view, segment]) => [segment, view as View]));

/**
 * /projects                              → projects list
 * /projects/:projectId                   → overview
 * /projects/:projectId/tasks             → task list (also board, gantt, wiki, integrations, plugins)
 * /projects/:projectId/tasks/:taskId     → task detail
 */
export function parseRoute(pathname: string): Route {
  const parts = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] !== "projects") return { view: "overview", projectId: null, taskId: null };
  const [, projectId = null, segment, taskId = null] = parts;
  if (!projectId) return { view: "projects", projectId: null, taskId: null };
  if (!segment) return { view: "overview", projectId, taskId: null };
  if (segment === "tasks" && taskId) return { view: "task", projectId, taskId };
  return { view: viewBySegment.get(segment) ?? "overview", projectId, taskId: null };
}

export function routePath(route: Route) {
  if (route.view === "projects" || !route.projectId) return "/projects";
  const base = `/projects/${encodeURIComponent(route.projectId)}`;
  if (route.view === "overview") return base;
  if (route.view === "task")
    return route.taskId ? `${base}/tasks/${encodeURIComponent(route.taskId)}` : `${base}/tasks`;
  return `${base}/${segments[route.view]}`;
}

const changeEvent = "projectflare:navigate";

function subscribe(onChange: () => void) {
  window.addEventListener("popstate", onChange);
  window.addEventListener(changeEvent, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(changeEvent, onChange);
  };
}

export function useRoute() {
  const pathname = useSyncExternalStore(subscribe, () => window.location.pathname);
  return parseRoute(pathname);
}

/**
 * Goes to a page. The query string (filters, search, page number) belongs to the page it was set on,
 * so it is dropped unless `search` gives the new one.
 */
export function navigate(route: Route, options: { replace?: boolean; search?: string } = {}) {
  const url = `${routePath(route)}${options.search ?? ""}`;
  if (url === `${window.location.pathname}${window.location.search}`) return;
  if (options.replace) window.history.replaceState(window.history.state, "", url);
  else {
    window.history.pushState(null, "", url);
    window.scrollTo({ top: 0 });
  }
  window.dispatchEvent(new Event(changeEvent));
}
