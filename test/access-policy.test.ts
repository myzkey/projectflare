import { describe, expect, it } from "vitest";
import {
  type AccessFacts,
  accessPolicy,
  createRequestAccess,
} from "../packages/core/src/application/usecases/access-policy";
import type { ProjectRole, WorkspaceRole } from "../packages/core/src/domain/access";
import { type AccessOperation, accessOperations } from "../packages/core/src/domain/access-policy";
import type { TokenRestriction } from "../packages/core/src/domain/api-token";
import { ApplicationError } from "../packages/core/src/domain/errors";

/**
 * One user who is `workspaceRole` in ws_1 and `projectRole` in prj_1 (ws_1's project; task tsk_1, page page_1 and
 * attachment att_1 are in it). prj_2 is another project of ws_1; ws_2 is an organization they are no member of.
 */
function facts(workspaceRole: WorkspaceRole | null, projectRole: ProjectRole | null): AccessFacts {
  const projects: Record<string, string> = { prj_1: "ws_1", prj_2: "ws_1", prj_x: "ws_2" };
  const accessTo = (projectId: string) =>
    projects[projectId]
      ? {
          workspaceId: projects[projectId] as string,
          workspaceRole: projects[projectId] === "ws_1" ? workspaceRole : null,
          projectRole: projectId === "prj_1" ? projectRole : null,
        }
      : null;
  return {
    findWorkspaceRole: async (workspaceId) => (workspaceId === "ws_1" ? workspaceRole : null),
    listUserWorkspaceRoles: async () => (workspaceRole ? [{ workspaceId: "ws_1", role: workspaceRole }] : []),
    findProjectAccess: async (projectId) => accessTo(projectId),
    listProjectAccess: async (projectIds) =>
      projectIds.flatMap((projectId) => {
        const access = accessTo(projectId);
        return access ? [{ projectId, ...access }] : [];
      }),
    findProjectIdOf: async (_kind, id) => (["tsk_1", "page_1", "att_1"].includes(id) ? "prj_1" : null),
    listUserProjectRoles: async () => (projectRole ? [{ projectId: "prj_1", role: projectRole }] : []),
  };
}

const token = (accessLevel: "read" | "write", projectIds: string[] | null = null): TokenRestriction => ({
  tokenId: "tok_1",
  workspaceId: "ws_1",
  accessLevel,
  purpose: "general",
  projectIds,
});

const policy = accessPolicy({ installationWorkspaceId: "ws_1" });
const user = { id: "usr_1" };

type Who = { workspace: WorkspaceRole | null; project: ProjectRole | null; token?: TokenRestriction };

async function outcome(who: Who, operation: AccessOperation, target?: string) {
  const access = createRequestAccess(user, who.token ?? null, { members: facts(who.workspace, who.project) });
  try {
    await policy.authorize(access, operation, target);
    return 200;
  } catch (error) {
    if (!(error instanceof ApplicationError)) throw error;
    return `${error.status} ${error.code}`;
  }
}

const owner: Who = { workspace: "owner", project: null };
const admin: Who = { workspace: "admin", project: null };
const projectAdmin: Who = { workspace: "member", project: "admin" };
const editor: Who = { workspace: "member", project: "editor" };
const viewer: Who = { workspace: "member", project: "viewer" };
const outsider: Who = { workspace: "member", project: null };
/** Left the organization: a project role is still recorded, but no longer counts. */
const leftOrganization: Who = { workspace: null, project: "editor" };
const stranger: Who = { workspace: null, project: null };

describe("access policy", () => {
  it.each<[string, Who, AccessOperation, string | undefined, number | string]>([
    // Signed-in users.
    ["a stranger reads their profile", stranger, "profile.read", undefined, 200],
    ["a stranger lists projects (only visible ones come back)", stranger, "projects.list", undefined, 200],
    // Organization.
    ["a member reads the organization", outsider, "workspace.read", "ws_1", 200],
    [
      "a stranger does not learn the organization exists",
      stranger,
      "workspace.read",
      "ws_1",
      "404 workspace_not_found",
    ],
    ["a member does not manage members", outsider, "members.manage", "ws_1", "403 forbidden"],
    ["an admin manages members", admin, "members.manage", "ws_1", 200],
    ["an owner manages plugins", owner, "plugins.manage", "ws_1", 200],
    ["a member leaves", outsider, "membership.leave", "ws_1", 200],
    ["a member marks their inbox read", outsider, "inbox.markAllRead", "ws_1", 200],
    // The installation and making organizations.
    ["the installation's admins manage it", admin, "installation.manage", undefined, 200],
    ["a member does not manage the installation", outsider, "installation.manage", undefined, "403 forbidden"],
    ["an admin somewhere makes an organization", admin, "workspace.create", undefined, 200],
    ["a member makes no organization", projectAdmin, "workspace.create", undefined, "403 forbidden"],
    // Project roles.
    ["a viewer reads tasks", viewer, "tasks.read", "prj_1", 200],
    ["a viewer does not edit tasks", viewer, "tasks.edit", "prj_1", "403 forbidden"],
    ["an editor edits tasks", editor, "tasks.edit", "prj_1", 200],
    ["an editor does not manage statuses", editor, "statuses.manage", "prj_1", "403 forbidden"],
    ["a project admin manages members of the project", projectAdmin, "projectMembers.manage", "prj_1", 200],
    ["an organization admin is admin of every project", admin, "project.export", "prj_2", 200],
    ["a member outside the project does not learn it exists", outsider, "tasks.read", "prj_1", "404 project_not_found"],
    [
      "a project role without the organization counts for nothing",
      leftOrganization,
      "tasks.read",
      "prj_1",
      "404 project_not_found",
    ],
    ["a missing project is not found", owner, "project.read", "prj_none", "404 project_not_found"],
    ["a viewer keeps their own saved views", viewer, "views.editOwn", "prj_1", 200],
    // Things of a project.
    ["a viewer reads a task", viewer, "task.read", "tsk_1", 200],
    ["a viewer does not edit a task", viewer, "task.edit", "tsk_1", "403 forbidden"],
    ["an editor edits a wiki page", editor, "wikiPage.edit", "page_1", 200],
    ["a viewer reads an attachment", viewer, "attachment.read", "att_1", 200],
    ["a missing task is not found", owner, "task.read", "tsk_none", "404 not_found"],
    ["an outsider does not learn about a task", outsider, "task.read", "tsk_1", "404 project_not_found"],
  ])("%s", async (_name, who, operation, target, expected) => {
    expect(await outcome(who, operation, target)).toBe(expected);
  });

  it.each<[string, Who, AccessOperation, string | undefined, number | string]>([
    ["a read-only token reads", { ...editor, token: token("read") }, "tasks.read", "prj_1", 200],
    [
      "a read-only token writes nothing",
      { ...editor, token: token("read") },
      "tasks.edit",
      "prj_1",
      "403 token_read_only",
    ],
    [
      "a read-only token keeps no saved views",
      { ...viewer, token: token("read") },
      "views.editOwn",
      "prj_1",
      "403 token_read_only",
    ],
    [
      "a read-only token marks no notification",
      { ...viewer, token: token("read") },
      "inbox.mark",
      undefined,
      "403 token_read_only",
    ],
    [
      "a read-only token marks no inbox read",
      { ...viewer, token: token("read") },
      "inbox.markAllRead",
      "ws_1",
      "403 token_read_only",
    ],
    ["a write token writes", { ...editor, token: token("write") }, "tasks.edit", "prj_1", 200],
    [
      "a token gives no more than the user's role",
      { ...viewer, token: token("write") },
      "tasks.edit",
      "prj_1",
      "403 forbidden",
    ],
    [
      "a token never administers an organization",
      { ...owner, token: token("write") },
      "members.manage",
      "ws_1",
      "403 forbidden",
    ],
    [
      "a token never administers the installation",
      { ...owner, token: token("write") },
      "installation.manage",
      undefined,
      "403 forbidden",
    ],
    [
      "a token never makes an organization",
      { ...owner, token: token("write") },
      "workspace.create",
      undefined,
      "403 forbidden",
    ],
    [
      "a token never leaves an organization",
      { ...outsider, token: token("write") },
      "membership.leave",
      "ws_1",
      "403 forbidden",
    ],
    [
      "a token reaches only its organization",
      { ...owner, token: { ...token("write"), workspaceId: "ws_2" } },
      "workspace.read",
      "ws_1",
      "404 workspace_not_found",
    ],
    [
      "a token reaches only its organization's projects",
      { ...owner, token: { ...token("write"), workspaceId: "ws_2" } },
      "tasks.read",
      "prj_1",
      "404 project_not_found",
    ],
    [
      "a token limited to some projects reaches them",
      { ...owner, token: token("write", ["prj_1"]) },
      "tasks.edit",
      "prj_1",
      200,
    ],
    [
      "a token limited to some projects does not learn of others",
      { ...owner, token: token("write", ["prj_1"]) },
      "tasks.read",
      "prj_2",
      "404 project_not_found",
    ],
    [
      "a limited token does not reach another project's task",
      { ...owner, token: token("read", ["prj_2"]) },
      "task.read",
      "tsk_1",
      "404 project_not_found",
    ],
  ])("tokens: %s", async (_name, who, operation, target, expected) => {
    expect(await outcome(who, operation, target)).toBe(expected);
  });

  it("states what every operation requires", () => {
    for (const operation of accessOperations) expect(policy.requirementOf(operation)).toHaveProperty("on");
  });

  it("keeps the projects one can open, within the token's reach", async () => {
    const projects = [
      { id: "prj_1", workspaceId: "ws_1" },
      { id: "prj_2", workspaceId: "ws_1" },
      { id: "prj_x", workspaceId: "ws_2" },
    ];
    const visible = async (who: Who) =>
      (
        await createRequestAccess(user, who.token ?? null, {
          members: facts(who.workspace, who.project),
        }).visibleProjects(projects)
      ).map((project) => project.id);
    expect(await visible(admin)).toEqual(["prj_1", "prj_2"]);
    expect(await visible(viewer)).toEqual(["prj_1"]);
    expect(await visible(outsider)).toEqual([]);
    expect(await visible(leftOrganization)).toEqual([]);
    expect(await visible({ ...admin, token: token("read", ["prj_2"]) })).toEqual(["prj_2"]);
  });

  it("reads many projects' roles together, as one by one and as visibleProjects say, remembering them", async () => {
    const ids = ["prj_1", "prj_2", "prj_x", "prj_gone"];
    const people: Who[] = [
      owner,
      admin,
      projectAdmin,
      editor,
      viewer,
      outsider,
      leftOrganization,
      { ...admin, token: token("read", ["prj_2"]) },
      { ...editor, token: token("write") },
    ];
    for (const who of people) {
      const one = createRequestAccess(user, who.token ?? null, { members: facts(who.workspace, who.project) });
      const byOne = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await one.projectRole(id)])));
      const members = facts(who.workspace, who.project);
      let batches = 0;
      let singles = 0;
      const many = createRequestAccess(user, who.token ?? null, {
        members: {
          ...members,
          listProjectAccess: (projectIds, userId) => (batches++, members.listProjectAccess(projectIds, userId)),
          findProjectAccess: (projectId, userId) => (singles++, members.findProjectAccess(projectId, userId)),
        },
      });
      const roles = await many.projectRoles([...ids, "prj_1"]);
      expect(Object.fromEntries(roles)).toEqual(byOne);
      const visible = await one.visibleProjects(
        ids.filter((id) => id !== "prj_gone").map((id) => ({ id, workspaceId: id === "prj_x" ? "ws_2" : "ws_1" })),
      );
      expect(ids.filter((id) => roles.get(id))).toEqual(visible.map((project) => project.id));
      // Asked again, one by one or together: nothing more is read.
      expect(await many.projectRole("prj_1")).toBe(byOne.prj_1);
      await many.projectRoles(ids);
      expect({ batches, singles }).toEqual({ batches: 1, singles: 0 });
    }
  });

  it("hides a project from a token that does not reach it, and tells nobody with a token they administer", async () => {
    const scoped = createRequestAccess(user, token("read", ["prj_2"]), { members: facts("owner", null) });
    expect(await scoped.projectRole("prj_1")).toBeNull();
    expect(await scoped.projectRole("prj_2")).toBe("admin");
    expect(await scoped.isAdminSomewhere()).toBe(false);
    expect(await createRequestAccess(user, null, { members: facts("owner", null) }).isAdminSomewhere()).toBe(true);
  });
});
