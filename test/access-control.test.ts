import { describe, expect, it } from "vitest";
import {
  apiRoutes,
  authorizeApiRoute,
  matchApiRoute,
  type RequestAccess,
} from "../packages/cloudflare/src/presentation/http/access-control";
import { apiHandlers } from "../packages/cloudflare/src/presentation/http/worker";
import type { ProjectRole, WorkspaceRole } from "../packages/core/src/domain/access";
import { hasProjectRole, isWorkspaceAdmin } from "../packages/core/src/domain/access";
import { ApplicationError } from "../packages/core/src/domain/errors";

/** A user who is `workspaceRole` in ws_1 and `projectRole` in prj_1 (tasks and pages belong to prj_1). */
function accessFor(workspaceRole: WorkspaceRole | null, projectRole: ProjectRole | null): RequestAccess {
  const role = workspaceRole && (isWorkspaceAdmin(workspaceRole) ? "admin" : projectRole);
  const requireProject = async (projectId: string, required: ProjectRole) => {
    if (projectId !== "prj_1" || !role) throw new ApplicationError("project_not_found", 404);
    if (!hasProjectRole(role, required)) throw new ApplicationError("forbidden", 403);
    return role;
  };
  return {
    user: { id: "usr_1", email: "user@example.com", name: "User", group: null },
    token: null,
    workspaceRole: async (id) => (id === "ws_1" ? workspaceRole : null),
    projectRole: async () => role ?? null,
    projectRoles: async (ids) => new Map(ids.map((id) => [id, role ?? null])),
    requireProject,
    requireResource: async (_kind, _id, required) => void (await requireProject("prj_1", required)),
    requireWorkspace: async (id, admin = false) => {
      if (id !== "ws_1" || !workspaceRole) throw new ApplicationError("workspace_not_found", 404);
      if (admin && !isWorkspaceAdmin(workspaceRole)) throw new ApplicationError("forbidden", 403);
      return workspaceRole;
    },
    requireAiActivityReport: async () => {
      throw new ApplicationError("ai_activity_token_required", 403);
    },
    visibleProjects: async (projects) => projects,
    isAdminSomewhere: async () => isWorkspaceAdmin(workspaceRole),
  };
}

async function status(access: RequestAccess, method: string, path: string) {
  try {
    await authorizeApiRoute(method, path, access);
    return 200;
  } catch (error) {
    return error instanceof ApplicationError ? error.status : 500;
  }
}

describe("API authorization", () => {
  const viewer = accessFor("member", "viewer");
  const editor = accessFor("member", "editor");
  const outsider = accessFor("member", null);
  const stranger = accessFor(null, null);
  const orgAdmin = accessFor("admin", null);

  it("lets viewers read a project but not change it", async () => {
    expect(await status(viewer, "GET", "/api/projects/prj_1/tasks")).toBe(200);
    expect(await status(viewer, "GET", "/api/tasks/tsk_1/comments")).toBe(200);
    expect(await status(viewer, "POST", "/api/projects/prj_1/tasks")).toBe(403);
    expect(await status(viewer, "PATCH", "/api/tasks/tsk_1")).toBe(403);
    expect(await status(viewer, "PATCH", "/api/projects/prj_1/tasks")).toBe(403);
    expect(await status(viewer, "POST", "/api/tasks/tsk_1/comments")).toBe(403);
    expect(await status(viewer, "PATCH", "/api/wiki/page_1")).toBe(403);
  });

  it("lets editors change content but not settings or members", async () => {
    expect(await status(editor, "POST", "/api/projects/prj_1/tasks")).toBe(200);
    expect(await status(editor, "PATCH", "/api/projects/prj_1/tasks")).toBe(200);
    expect(await status(editor, "POST", "/api/wiki/page_1/attachments")).toBe(200);
    expect(await status(editor, "POST", "/api/projects/prj_1/statuses")).toBe(403);
    expect(await status(editor, "GET", "/api/projects/prj_1/webhook-endpoints")).toBe(403);
    expect(await status(editor, "POST", "/api/projects/prj_1/members")).toBe(403);
  });

  it("hides projects from people outside them and gives organization admins every project", async () => {
    expect(await status(outsider, "GET", "/api/projects/prj_1/tasks")).toBe(404);
    expect(await status(outsider, "GET", "/api/attachments/att_1/content")).toBe(404);
    expect(await status(orgAdmin, "PATCH", "/api/projects/prj_1/members/usr_2")).toBe(200);
    expect(await status(orgAdmin, "POST", "/api/workspaces/ws_1/projects")).toBe(200);
    expect(await status(editor, "POST", "/api/workspaces/ws_1/projects")).toBe(403);
  });

  it("keeps people outside the organization out of it but lets them accept an invitation", async () => {
    expect(await status(stranger, "GET", "/api/workspaces/ws_1/members")).toBe(404);
    expect(await status(stranger, "GET", "/api/me")).toBe(200);
    expect(await status(stranger, "GET", "/api/invite/pfi_token")).toBe(200);
    expect(await status(stranger, "POST", "/api/invite/pfi_token/accept")).toBe(200);
    expect(await status(stranger, "POST", "/api/workspaces")).toBe(403);
    expect(await status(stranger, "GET", "/api/workspaces/ws_1/tasks/by-key")).toBe(404);
    expect(await status(outsider, "GET", "/api/workspaces/ws_1/tasks/by-key")).toBe(200);
  });

  it("lets every member, and only members, leave the organization, never with a token", async () => {
    expect(await status(viewer, "POST", "/api/workspaces/ws_1/leave")).toBe(200);
    expect(await status(orgAdmin, "POST", "/api/workspaces/ws_1/leave")).toBe(200);
    expect(await status(stranger, "POST", "/api/workspaces/ws_1/leave")).toBe(404);
    const withToken = { ...viewer, token: { workspaceId: "ws_1", accessLevel: "write" } } as RequestAccess;
    expect(await status(withToken, "POST", "/api/workspaces/ws_1/leave")).toBe(403);
  });

  it("refuses routes that have no rule", async () => {
    expect(await status(orgAdmin, "DELETE", "/api/projects/prj_1")).toBe(404);
    expect(await status(orgAdmin, "GET", "/api/secret")).toBe(404);
  });

  it("gives every route in the table exactly one handler", () => {
    // Every handler map of every *-routes.ts module, so a module added later is covered without editing this test.
    const routeModules = import.meta.glob<Record<string, unknown>>(
      "../packages/cloudflare/src/presentation/http/*-routes.ts",
      { eager: true },
    );
    const handlerMaps = Object.values(routeModules).flatMap((exports) =>
      Object.values(exports).filter(
        (value): value is Record<string, unknown> =>
          typeof value === "object" && value !== null && !Array.isArray(value),
      ),
    );
    expect(handlerMaps.length).toBeGreaterThanOrEqual(15);
    const fromModules = handlerMaps.flatMap((handlers) => Object.keys(handlers));
    // No route is handled twice (a later module would silently replace the earlier handler).
    expect(new Set(fromModules).size).toBe(fromModules.length);
    // And every module's routes are merged into apiHandlers, which has a handler for each route and no other.
    expect([...fromModules].sort()).toEqual(Object.keys(apiHandlers).sort());
    expect(Object.keys(apiHandlers).sort()).toEqual([...apiRoutes].sort());
  });

  it("matches a route and names its parameters", () => {
    expect(matchApiRoute("PATCH", "/api/projects/prj_1/statuses/st%201")).toMatchObject({
      route: "PATCH /api/projects/:projectId/statuses/:statusId",
      params: { projectId: "prj_1", statusId: "st 1" },
    });
    expect(matchApiRoute("GET", "/api/workspaces/ws_1/tasks/PF-142")?.params).toEqual({
      workspaceId: "ws_1",
      key: "PF-142",
    });
    // The references' lookup is its own route, matched before tasks/:key.
    expect(matchApiRoute("GET", "/api/workspaces/ws_1/tasks/by-key")).toMatchObject({
      route: "GET /api/workspaces/:workspaceId/tasks/by-key",
      params: { workspaceId: "ws_1" },
    });
    expect(matchApiRoute("PUT", "/api/projects/prj_1")).toBeNull();
  });
});
