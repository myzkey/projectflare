import { http, HttpResponse } from "msw";
import { me, members, projects, statuses, tasks, workspace } from "./fixtures";

/**
 * The API reads the app makes on most screens, answered with the sample data: the session, the projects, a
 * project's statuses and members, the tasks across projects, and the organization's own emoji (none). A story lists them in `parameters.msw.handlers`,
 * with its own handlers for what it changes (see docs/development.md, "Component catalogue").
 */
export const apiHandlers = [
  http.get("/api/me", () => HttpResponse.json(me)),
  http.get("/api/workspaces", () => HttpResponse.json([workspace])),
  http.get("/api/workspaces/:workspaceId/projects", () => HttpResponse.json(projects)),
  http.get("/api/workspaces/:workspaceId/tasks", () => HttpResponse.json({ tasks, truncated: false })),
  http.get("/api/workspaces/:workspaceId/custom-emojis", () => HttpResponse.json([])),
  http.get("/api/projects/:projectId/statuses", ({ params }) =>
    HttpResponse.json(statuses.map((status) => ({ ...status, project_id: params.projectId }))),
  ),
  http.get("/api/projects/:projectId/members", () => HttpResponse.json(members)),
];
