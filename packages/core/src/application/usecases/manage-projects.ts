import { checkDate, checkTextFields } from "../../domain/input-checks";
import { type HttpUrl, type Name, parseDateRange, parseHttpUrl, parseName, storedValue } from "../../domain/values";
import { ApplicationError } from "../../domain/errors";
import { isProjectRole, type ProjectRole } from "../../domain/access";
import {
  isProjectKey,
  isProjectSlug,
  isProjectColor,
  isProjectIcon,
  normalizeProjectKey,
  type Project,
  suggestProjectKey,
  suggestProjectSlug,
  type Workspace,
  workspaceNameOf,
} from "../../domain/project";
import { defaultTaskStatuses } from "../../domain/task";
import type { ProjectMemberInput, ProjectRepository, ProjectUseCasePorts, UserWorkspace } from "../../ports/projects";
import type { Actor } from "./access-policy";
import { limitPolicy } from "./limit-policy";

/**
 * The organizations the user belongs to, with their role in each (never the instance's other ones). An API token
 * sees only its own organization.
 */
export async function listWorkspacesUseCase(
  actor: Actor<"user" | "token">,
  ports: ProjectUseCasePorts,
): Promise<UserWorkspace[]> {
  const workspaces = await ports.projects.listUserWorkspaces(actor.user.id);
  const token = actor.token;
  return token ? workspaces.filter((workspace) => workspace.id === token.workspaceId) : workspaces;
}

export async function createWorkspaceUseCase(
  input: { name?: unknown; ownerUserId: string },
  ports: ProjectUseCasePorts,
): Promise<Workspace> {
  const name = workspaceNameOf(input.name) ?? "Untitled workspace";
  const now = ports.clock.now();
  const workspace: Workspace = {
    id: ports.ids.create(),
    name,
    createdAt: now,
    updatedAt: now,
  };

  await limitPolicy(ports.limits).withinOwnedWorkspaces(input.ownerUserId, {
    write: () => ports.projects.createWorkspace(workspace, input.ownerUserId),
    undo: () => ports.projects.deleteWorkspace(workspace.id),
  });
  return workspace;
}

export async function listProjectsUseCase(
  input: { workspaceId?: string },
  ports: ProjectUseCasePorts,
): Promise<Project[]> {
  return ports.projects.listProjects(input.workspaceId);
}

/**
 * The projects the actor can open (of one organization, or of all), each with the actor's role there (myRole). The
 * roles of all the projects are read together, so the cost does not grow with the number of projects; a project
 * the actor has no role in (or that their token keeps out of sight) is one they cannot open, as visibleProjects says.
 */
export async function listVisibleProjectsUseCase(
  input: { workspaceId?: string },
  actor: Actor<"projectRoles">,
  ports: { projects: Pick<ProjectRepository, "listProjects"> },
): Promise<(Project & { myRole: ProjectRole })[]> {
  const projects = await ports.projects.listProjects(input.workspaceId);
  const roles = await actor.projectRoles(projects.map((project) => project.id));
  return projects.flatMap((project) => {
    const myRole = roles.get(project.id);
    return myRole ? [{ ...project, myRole }] : [];
  });
}

/** The ids of the organization's projects the actor can open. */
export async function visibleProjectIdsUseCase(
  workspaceId: string,
  actor: Actor<"visibleProjects">,
  ports: { projects: Pick<ProjectRepository, "listProjects"> },
): Promise<string[]> {
  return (await actor.visibleProjects(await ports.projects.listProjects(workspaceId))).map((project) => project.id);
}

export async function getProjectUseCase(projectId: string, ports: ProjectUseCasePorts): Promise<Project | null> {
  return ports.projects.findProject(projectId);
}

/** A project's text fields and their longest lengths. */
const projectTextFields = {
  name: 200,
  slug: 100,
  key: 20,
  description: 10_000,
  status: 50,
  startsOn: null,
  dueOn: null,
  githubRepositoryUrl: 500,
  icon: 64,
  color: 64,
};

/** A project's name as sent: a Name of at most 200 characters; blank (or left out) is null. */
function projectNameOf(value: unknown): Name | null {
  if (value === undefined || value === null || (typeof value === "string" && !value.trim())) return null;
  return parseName(value, { field: "name", max: projectTextFields.name });
}

/** A repository link as sent: an http(s) URL; null or blank is null (none), left out undefined. */
function repositoryUrlOf(value: string | null | undefined): HttpUrl | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || !value.trim()) return null;
  return parseHttpUrl(value, { field: "githubRepositoryUrl", max: projectTextFields.githubRepositoryUrl });
}

export async function createProjectUseCase(
  input: {
    workspaceId: string;
    ownerUserId: string;
    name?: string | null;
    /** Empty: made from the name. */
    slug?: string | null;
    /** The start of its tasks' keys (PF); empty: made from the slug. */
    key?: string | null;
    description?: string | null;
    status?: string | null;
    startsOn?: string | null;
    dueOn?: string | null;
    githubRepositoryUrl?: string | null;
    /** People of the organization to add besides the owner. */
    members?: { userId?: unknown; role?: unknown }[] | null;
  },
  ports: ProjectUseCasePorts,
): Promise<Project> {
  checkTextFields(input, projectTextFields);
  // Stored as the dates they are (YYYY-MM-DD), the start not after the due date.
  const dates = parseDateRange(checkDate(input.startsOn, "startsOn") || null, checkDate(input.dueOn, "dueOn") || null);
  const githubRepositoryUrl = repositoryUrlOf(input.githubRepositoryUrl);
  const name = projectNameOf(input.name) ?? "Untitled project";
  const slug = input.slug?.trim()
    ? await requireFreeSlug(input.workspaceId, input.slug.trim(), ports)
    : await freeSlugFor(input.workspaceId, name, ports);
  const key = input.key?.trim()
    ? await requireFreeKey(input.workspaceId, input.key, ports)
    : await freeKeyFor(input.workspaceId, slug, ports);
  const members = await readMembers(input.workspaceId, input.ownerUserId, input.members ?? [], ports);
  const now = ports.clock.now();
  const project: Project = {
    id: ports.ids.create(),
    workspaceId: input.workspaceId,
    name,
    slug,
    key,
    description: input.description || null,
    status: input.status || "active",
    startsOn: dates.start,
    dueOn: dates.end,
    githubRepositoryUrl: githubRepositoryUrl ?? null,
    createdAt: now,
    updatedAt: now,
  };

  // Whoever creates a project administers it; the others join with the roles they were given.
  const owner: ProjectMemberInput = { userId: input.ownerUserId, role: "admin" };
  // Within the instance's project limit (docs/limits.md); undone if concurrent creations passed together.
  await limitPolicy(ports.limits).withinInstanceLimit("maxProjects", 1, {
    write: () => ports.projects.createProject(project, [owner, ...members], defaultTaskStatuses()),
    undo: () => ports.projects.deleteProject(project.id),
  });
  return project;
}

async function requireFreeSlug(workspaceId: string, slug: string, ports: ProjectUseCasePorts, exceptId?: string) {
  if (!isProjectSlug(slug)) throw new ApplicationError("invalid_slug", 400);
  if (await ports.projects.projectSlugTaken(workspaceId, slug, exceptId)) throw new ApplicationError("slug_taken", 409);
  return slug;
}

/** The name's slug, numbered when taken ("site", "site-2", ...). */
async function freeSlugFor(workspaceId: string, name: string, ports: ProjectUseCasePorts) {
  const base = suggestProjectSlug(name).slice(0, 44).replace(/-+$/, "") || "project";
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (isProjectSlug(slug) && !(await ports.projects.projectSlugTaken(workspaceId, slug))) return slug;
  }
}

async function requireFreeKey(workspaceId: string, value: string, ports: ProjectUseCasePorts, exceptId?: string) {
  const key = normalizeProjectKey(value);
  if (!isProjectKey(key)) throw new ApplicationError("invalid_project_key", 400);
  if (await ports.projects.projectKeyTaken(workspaceId, key, exceptId)) {
    throw new ApplicationError("project_key_taken", 409);
  }
  return key;
}

/** The slug's key, numbered when taken ("WR", "WR2", ...). */
async function freeKeyFor(workspaceId: string, slug: string, ports: ProjectUseCasePorts) {
  const base = suggestProjectKey(slug).slice(0, 4);
  for (let n = 1; ; n++) {
    const key = n === 1 ? base : `${base}${n}`;
    if (!(await ports.projects.projectKeyTaken(workspaceId, key))) return key;
  }
}

/** Only people of the organization, each once; the owner is already the admin. */
async function readMembers(
  workspaceId: string,
  ownerUserId: string,
  input: { userId?: unknown; role?: unknown }[],
  ports: ProjectUseCasePorts,
): Promise<ProjectMemberInput[]> {
  if (!Array.isArray(input)) throw new ApplicationError("invalid_field", 400, { field: "members" });
  if (input.length === 0) return [];
  // Each one an object: anything else (null, a string) is the caller's mistake, not a 500.
  if (!input.every((member) => member && typeof member === "object" && !Array.isArray(member))) {
    throw new ApplicationError("invalid_field", 400, { field: "members" });
  }
  const inWorkspace = new Set(await ports.projects.workspaceMemberIds(workspaceId));
  const members = new Map<string, ProjectMemberInput>();
  for (const member of input) {
    if (typeof member.userId !== "string" || !inWorkspace.has(member.userId)) {
      throw new ApplicationError("member_not_in_workspace", 400);
    }
    if (!isProjectRole(member.role)) throw new ApplicationError("invalid_role", 400);
    if (member.userId !== ownerUserId) members.set(member.userId, { userId: member.userId, role: member.role });
  }
  return [...members.values()];
}

/** An icon to store: one emoji, or null when taken away. */
function requireIcon(value: string | null): string | null {
  const icon = value?.trim();
  if (!icon) return null;
  if (!isProjectIcon(icon)) throw new ApplicationError("invalid_project_icon", 400);
  return icon;
}

/** A colour to store: one of the project colours, or null for the one that follows from its id. */
function requireColor(value: string | null): string | null {
  const color = value?.trim();
  if (!color) return null;
  if (!isProjectColor(color)) throw new ApplicationError("invalid_project_color", 400);
  return color;
}

export async function updateProjectUseCase(
  projectId: string,
  input: {
    name?: string | null;
    slug?: string | null;
    /** A new key renames the keys of the project's tasks (they are computed from it). */
    key?: string | null;
    /** One emoji; null or "" takes it away. */
    icon?: string | null;
    /** One of projectColorNames; null or "" goes back to the colour from its id. */
    color?: string | null;
    description?: string | null;
    status?: string | null;
    startsOn?: string | null;
    dueOn?: string | null;
    githubRepositoryUrl?: string | null;
  },
  ports: ProjectUseCasePorts,
): Promise<Project> {
  checkTextFields(input, projectTextFields);
  const startsOn = checkDate(input.startsOn, "startsOn");
  const dueOn = checkDate(input.dueOn, "dueOn");
  const githubRepositoryUrl = repositoryUrlOf(input.githubRepositoryUrl);
  const name = projectNameOf(input.name);
  const existing = await ports.projects.findProject(projectId);
  if (!existing) throw new ApplicationError("project_not_found", 404);
  // Left out: kept. Given as null or "": cleared. A date that moves keeps the start on or before the due date.
  const dates = {
    start: startsOn === undefined ? existing.startsOn : startsOn || null,
    end: dueOn === undefined ? existing.dueOn : dueOn || null,
  };
  if (startsOn !== undefined || dueOn !== undefined) parseDateRange(dates.start, dates.end);

  const key =
    input.key?.trim() && normalizeProjectKey(input.key) !== existing.key
      ? await requireFreeKey(existing.workspaceId, input.key, ports, projectId)
      : (existing.key ?? (await freeKeyFor(existing.workspaceId, existing.slug, ports)));
  await ports.projects.updateProject(projectId, {
    name: name ?? storedValue<Name>(existing.name),
    slug:
      input.slug?.trim() && input.slug.trim() !== existing.slug
        ? await requireFreeSlug(existing.workspaceId, input.slug.trim(), ports, projectId)
        : existing.slug,
    key,
    // Every task's key is made from it: the list's changes cannot say that, so it is read whole again.
    taskKeysChanged: key !== existing.key,
    icon: input.icon === undefined ? (existing.icon ?? null) : requireIcon(input.icon),
    color: input.color === undefined ? (existing.color ?? null) : requireColor(input.color),
    description: input.description === undefined ? existing.description : input.description?.trim() || null,
    status: input.status || existing.status,
    startsOn: dates.start,
    dueOn: dates.end,
    // Left out (or null, as before) keeps the link; "" takes it away.
    githubRepositoryUrl:
      githubRepositoryUrl === undefined || (githubRepositoryUrl === null && input.githubRepositoryUrl === null)
        ? existing.githubRepositoryUrl
        : githubRepositoryUrl,
    updatedAt: ports.clock.now(),
  });

  const updated = await ports.projects.findProject(projectId);
  if (!updated) throw new ApplicationError("project_not_found", 404);
  return updated;
}
