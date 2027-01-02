import { describe, expect, it } from "vitest";
import {
  apiRoutes,
  authorizeApiRoute,
  matchApiRoute,
  type RequestAccess,
} from "../packages/cloudflare/src/presentation/http/access-control";
import {
  type AccessFacts,
  accessPolicy,
  createRequestAccess,
} from "../packages/core/src/application/usecases/access-policy";
import type { ProjectRole, WorkspaceRole } from "../packages/core/src/domain/access";
import {
  type AccessOperation,
  accessOperations,
  type AccessRequirement,
  accessRequirements,
} from "../packages/core/src/domain/access-policy";
import type { TokenRestriction } from "../packages/core/src/domain/api-token";
import { ApplicationError } from "../packages/core/src/domain/errors";

// Who may do what, for every operation and every route, every role and every kind of token.
//
// Two things are pinned. The tables themselves (what each operation requires, which operation each route is) are
// written out in __snapshots__/access-matrix/rules.txt: a change to either shows there, to be read and agreed to.
// What a requirement means for each caller is stated once more below (`expected`), from the policy's description
// and not from its code, and every operation and route is checked against it for every caller.

/** The organization the installation was set up with (its admins administer the installation). */
const home = "ws_demo";
const ids = { workspace: home, project: "prj_1", task: "tsk_1", wiki_page: "page_1", attachment: "att_1" };

const roles = {
  /** Signed in, in no organization. */
  stranger: { workspace: null, project: null },
  /** A member of the organization who is not in the project. */
  outsider: { workspace: "member", project: null },
  viewer: { workspace: "member", project: "viewer" },
  editor: { workspace: "member", project: "editor" },
  projectAdmin: { workspace: "member", project: "admin" },
  organizationAdmin: { workspace: "admin", project: null },
  owner: { workspace: "owner", project: null },
} as const satisfies Record<string, { workspace: WorkspaceRole | null; project: ProjectRole | null }>;
type Role = keyof typeof roles;

const general = { tokenId: "tok_1", workspaceId: home, purpose: "general", projectIds: null } as const;
const tokens = {
  /** Signed in through the browser. */
  none: null,
  write: { ...general, accessLevel: "write" },
  readOnly: { ...general, accessLevel: "read" },
  /** Limited to another project of the same organization. */
  otherProject: { ...general, accessLevel: "write", projectIds: ["prj_2"] },
  /** Made in another organization. */
  otherOrganization: { ...general, accessLevel: "write", workspaceId: "ws_2" },
  /** Only reports AI Activity, to the project. */
  recording: { ...general, accessLevel: "write", purpose: "ai_activity", projectIds: [ids.project] },
  /** Reports to another project of the same organization. */
  recordingElsewhere: { ...general, accessLevel: "write", purpose: "ai_activity", projectIds: ["prj_2"] },
} as const satisfies Record<string, TokenRestriction | null>;
type Token = keyof typeof tokens;

/** The organization `home` with project prj_1 (tsk_1, page_1 and att_1 are in it), where the caller is `role`. */
function facts(role: Role): AccessFacts {
  const { workspace, project } = roles[role];
  const accessTo = (projectId: string) =>
    projectId === ids.project ? { workspaceId: home, workspaceRole: workspace, projectRole: project } : null;
  return {
    findWorkspaceRole: async (workspaceId) => (workspaceId === home ? workspace : null),
    listUserWorkspaceRoles: async () => (workspace ? [{ workspaceId: home, role: workspace }] : []),
    findProjectAccess: async (projectId) => accessTo(projectId),
    listProjectAccess: async (projectIds) =>
      projectIds.flatMap((projectId) => {
        const access = accessTo(projectId);
        return access ? [{ projectId, ...access }] : [];
      }),
    findProjectIdOf: async (kind, id) => (id === ids[kind] ? ids.project : null),
    listUserProjectRoles: async () => (project ? [{ projectId: ids.project, role: project }] : []),
  };
}

const accessOf = (role: Role, token: Token) =>
  createRequestAccess({ id: "usr_1" }, tokens[token], { members: facts(role) });

async function outcomeOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
    return "allowed";
  } catch (error) {
    if (!(error instanceof ApplicationError)) throw error;
    return `${error.status} ${error.code}`;
  }
}

const rank = { viewer: 1, editor: 2, admin: 3 } as const;

/**
 * What the policy's description (domain/access-policy.ts) gives a caller for a requirement, stated here apart from
 * the code that applies it.
 */
function expected(requirement: AccessRequirement, role: Role, token: Token): string {
  const restriction = tokens[token];
  const admin = role === "organizationAdmin" || role === "owner";
  const readOnly = restriction?.accessLevel === "read";
  const recording = restriction?.purpose === "ai_activity";
  // A token reaches only its own organization, and only its projects when it names some.
  const inOrganization = roles[role].workspace !== null && token !== "otherOrganization";
  const projectRole = admin ? "admin" : roles[role].project;
  const inProject = inOrganization && projectRole !== null && token !== "otherProject";

  // A recording token and the reporting operations go only with each other.
  if (requirement.on === "aiActivityReport") {
    if (!recording) return "403 ai_activity_token_required";
    // Only to the projects the token names, and as an editor there.
    if (!projectRole || token === "recordingElsewhere") return "404 project_not_found";
    return rank[projectRole] >= rank.editor ? "allowed" : "403 forbidden";
  }
  if (recording) return "403 token_purpose";

  const organization = (needsAdmin: boolean) => {
    if (!inOrganization) return "404 workspace_not_found";
    // Administering an organization is never done with a token.
    return needsAdmin && (!admin || restriction) ? "403 forbidden" : null;
  };
  const project = (needs: ProjectRole) => {
    // Someone outside the project does not learn that it exists.
    if (!inProject || !projectRole) return "404 project_not_found";
    if (rank[projectRole] < rank[needs]) return "403 forbidden";
    return needs !== "viewer" && readOnly ? "403 token_read_only" : null;
  };

  let refused: string | null;
  switch (requirement.on) {
    case "user":
      refused = null;
      break;
    case "workspace":
      refused = organization(requirement.role === "admin");
      if (!refused && "noToken" in requirement && restriction) refused = "403 forbidden";
      break;
    case "installation":
      refused = organization(true);
      break;
    case "anyWorkspaceAdmin":
      refused = admin && !restriction ? null : "403 forbidden";
      break;
    default:
      refused = project(requirement.role);
  }
  if (refused) return refused;
  return "writes" in requirement && readOnly ? "403 token_read_only" : "allowed";
}

/** The id an operation's requirement is about. */
function targetOf(requirement: AccessRequirement): string | undefined {
  switch (requirement.on) {
    case "user":
    case "installation":
    case "anyWorkspaceAdmin":
      return undefined;
    case "workspace":
      return ids.workspace;
    case "project":
    case "aiActivityReport":
      return ids.project;
    default:
      return ids[requirement.on];
  }
}

const parameters: Record<string, string> = {
  workspaceId: ids.workspace,
  projectId: ids.project,
  taskId: ids.task,
  pageId: ids.wiki_page,
  attachmentId: ids.attachment,
};

/** A request for the route: its method and a path with an id for each parameter. */
function requestFor(route: string) {
  const [method, pattern] = route.split(" ") as [string, string];
  return { method, path: pattern.replace(/:(\w+)/g, (_match, name: string) => parameters[name] ?? `any_${name}`) };
}

const describeRequirement = (requirement: AccessRequirement) =>
  [
    requirement.on,
    "role" in requirement ? requirement.role : "",
    "writes" in requirement ? "+writes" : "",
    "noToken" in requirement ? "+noToken" : "",
  ]
    .filter(Boolean)
    .join(" ");

const policy = accessPolicy({ installationWorkspaceId: home });
const callers = (Object.keys(roles) as Role[]).flatMap((role) =>
  (Object.keys(tokens) as Token[]).map((token) => ({ role, token })),
);

describe("the access matrix", () => {
  it("writes out what every operation requires and which operation every route is", async () => {
    const column = (text: string, width: number) => text.padEnd(width);
    const operations = accessOperations.map(
      (operation) => `${column(operation, 28)} ${describeRequirement(accessRequirements[operation])}`,
    );
    const routes = apiRoutes.map((route) => {
      const { method, path } = requestFor(route);
      const matched = matchApiRoute(method, path);
      // A route an earlier one shadows would never be reached under its own name.
      expect(matched?.route, route).toBe(route);
      return `${column(route, 84)} ${matched?.operation}`;
    });
    await expect(
      ["# What each operation requires", ...operations, "", "# The operation each route is", ...routes, ""].join("\n"),
    ).toMatchFileSnapshot("__snapshots__/access-matrix/rules.txt");
  });

  it("gives every operation to exactly the callers its requirement names", async () => {
    const wrong: string[] = [];
    for (const operation of accessOperations) {
      const requirement = accessRequirements[operation];
      for (const { role, token } of callers) {
        const got = await outcomeOf(() => policy.authorize(accessOf(role, token), operation, targetOf(requirement)));
        const want = expected(requirement, role, token);
        if (got !== want) wrong.push(`${operation} as ${role} with token ${token}: ${got}, expected ${want}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("gives every route to exactly the callers its operation's requirement names", async () => {
    const wrong: string[] = [];
    for (const route of apiRoutes) {
      const { method, path } = requestFor(route);
      const operation = matchApiRoute(method, path)?.operation as AccessOperation;
      for (const { role, token } of callers) {
        const access = accessOf(role, token) as unknown as RequestAccess;
        const got = await outcomeOf(() => authorizeApiRoute(method, path, access));
        const want = expected(accessRequirements[operation], role, token);
        if (got !== want) wrong.push(`${route} as ${role} with token ${token}: ${got}, expected ${want}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("lets a read-only token call no route that changes something", async () => {
    const open: string[] = [];
    for (const route of apiRoutes.filter((route) => !route.startsWith("GET "))) {
      const { method, path } = requestFor(route);
      for (const role of Object.keys(roles) as Role[]) {
        const access = accessOf(role, "readOnly") as unknown as RequestAccess;
        if ((await outcomeOf(() => authorizeApiRoute(method, path, access))) === "allowed") open.push(route);
      }
    }
    expect([...new Set(open)]).toEqual([]);
  });

  it("hides what is not there, or is elsewhere, from those who may open everything", async () => {
    const owner = accessOf("owner", "none");
    for (const [operation, target, answer] of [
      ["workspace.read", "ws_2", "404 workspace_not_found"],
      ["project.read", "prj_2", "404 project_not_found"],
      ["task.read", "tsk_2", "404 not_found"],
      ["wikiPage.read", "page_2", "404 not_found"],
      ["attachment.read", "att_2", "404 not_found"],
    ] as const) {
      expect(await outcomeOf(() => policy.authorize(owner, operation, target)), operation).toBe(answer);
    }
  });

  it("has a route for every operation but reporting AI Activity, which is an MCP tool", () => {
    const routed = new Set<string>();
    for (const route of apiRoutes) {
      const { method, path } = requestFor(route);
      routed.add(matchApiRoute(method, path)?.operation ?? "");
    }
    expect(accessOperations.filter((operation) => !routed.has(operation))).toEqual(["aiActivity.report"]);
  });
});
