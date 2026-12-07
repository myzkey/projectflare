import { useSyncExternalStore } from "react";

/** The pages in the navigation. */
export const navigationViews = [
  "projects",
  "overview",
  "tasks",
  "board",
  "plan",
  "wiki",
  "integrations",
  "plugins",
  "members",
  "settings",
] as const;
export type NavigationView = (typeof navigationViews)[number];

/** A page of the app: the navigation pages, plus the pages of one task. */
export type View = NavigationView | "task" | "newTask" | "editTask" | "invite" | "account";

export type Route = {
  view: View;
  /** The project in the path; null on the projects list, or on "/" before a project is picked. */
  projectId: string | null;
  taskId: string | null;
  /** The invitation token on /invite/:token. */
  token?: string;
};

const segments: Record<
  Exclude<View, "projects" | "overview" | "task" | "newTask" | "editTask" | "settings" | "invite" | "account">,
  string
> = {
  tasks: "tasks",
  board: "board",
  plan: "gantt",
  wiki: "wiki",
  integrations: "integrations",
  plugins: "plugins",
  members: "members",
};
const viewBySegment = new Map(Object.entries(segments).map(([view, segment]) => [segment, view as View]));

/**
 * /projects                              → projects list
 * /projects/:projectId                   → overview
 * /projects/:projectId/tasks             → task list (also board, gantt, wiki, integrations, plugins)
 * /projects/:projectId/tasks/new         → new task
 * /projects/:projectId/tasks/:taskId     → task detail
 * /projects/:projectId/tasks/:taskId/edit → edit task
 * /projects/:projectId/members           → project members
 * /settings                              → organization settings
 * /account                               → the signed-in person's own settings
 * /invite/:token                         → accept an invitation
 */
export function parseRoute(pathname: string): Route {
  const parts = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (parts[0] === "settings") return { view: "settings", projectId: null, taskId: null };
  if (parts[0] === "account") return { view: "account", projectId: null, taskId: null };
  if (parts[0] === "invite" && parts[1]) return { view: "invite", projectId: null, taskId: null, token: parts[1] };
  if (parts[0] !== "projects") return { view: "overview", projectId: null, taskId: null };
  const [, projectId = null, segment, taskId = null, action] = parts;
  if (!projectId) return { view: "projects", projectId: null, taskId: null };
  if (!segment) return { view: "overview", projectId, taskId: null };
  if (segment === "tasks" && taskId === "new") return { view: "newTask", projectId, taskId: null };
  if (segment === "tasks" && taskId && action === "edit") return { view: "editTask", projectId, taskId };
  if (segment === "tasks" && taskId) return { view: "task", projectId, taskId };
  return { view: viewBySegment.get(segment) ?? "overview", projectId, taskId: null };
}

export function routePath(route: Route) {
  if (route.view === "settings") return "/settings";
  if (route.view === "account") return "/account";
  if (route.view === "invite") return `/invite/${encodeURIComponent(route.token ?? "")}`;
  if (route.view === "projects" || !route.projectId) return "/projects";
  const base = `/projects/${encodeURIComponent(route.projectId)}`;
  if (route.view === "overview") return base;
  if (route.view === "newTask") return `${base}/tasks/new`;
  if (route.view === "task" || route.view === "editTask") {
    if (!route.taskId) return `${base}/tasks`;
    const task = `${base}/tasks/${encodeURIComponent(route.taskId)}`;
    return route.view === "editTask" ? `${task}/edit` : task;
  }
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

/** The project in the current path. */
export function useProjectId() {
  return useRoute().projectId;
}
