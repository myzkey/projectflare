import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createD1MemberRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/member-repository";
import { createD1MilestoneRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/milestone-repository";
import {
  projectFromRow,
  projectMembershipFromRow,
} from "../packages/cloudflare/src/infrastructure/database/repositories/project-mapper";
import { createD1ProjectRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/project-repository";
import { createD1TaskCategoryRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/task-category-repository";
import {
  presentMilestone,
  presentProject,
  presentProjectMembers,
  presentTaskCategory,
} from "../packages/cloudflare/src/presentation/project-presenter";
import type { Milestone } from "../packages/core/src/domain/milestone";
import type { Project } from "../packages/core/src/domain/project";
import { defaultTaskStatuses } from "../packages/core/src/domain/task";
import type { TaskCategory } from "../packages/core/src/domain/task-category";
import type { CalendarDate, HttpUrl, Name } from "../packages/core/src/domain/values";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const now = "2026-06-01T09:30:00.000Z";
const stored = "2026-06-01 09:30:00";

const project = (overrides: Partial<Project> = {}): Project => ({
  id: "p2",
  workspaceId: "w1",
  name: "Website",
  slug: "website",
  key: "WEB",
  description: "The new site",
  status: "active",
  startsOn: "2026-06-01" as CalendarDate,
  dueOn: "2026-07-15" as CalendarDate,
  githubRepositoryUrl: "https://github.com/example/site" as HttpUrl,
  createdAt: now,
  updatedAt: now,
  ...overrides,
});

describe.each(testDialects)("the project aggregate's mappers on %s", (dialect) => {
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    await db.exec(`
      INSERT INTO users (id, email, name) VALUES ('u1', 'u1@example.com', 'Uma'), ('u2', 'u2@example.com', NULL);
      INSERT INTO workspaces (id, name) VALUES ('w1', 'W1');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('w1', 'u1', 'owner'), ('w1', 'u2', 'member');
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('p1', 'w1', 'P', 'p', 'PF');
    `);
  });

  it("writes a project's fields to its columns and reads the same project back, with its organization's name", async () => {
    const projects = createD1ProjectRepository(db.env);
    await projects.createProject(project(), [{ userId: "u1", role: "admin" }], defaultTaskStatuses());
    expect(await db.get("SELECT * FROM projects WHERE id = 'p2'")).toMatchObject({
      workspace_id: "w1",
      starts_on: "2026-06-01",
      due_on: "2026-07-15",
      github_repository_url: "https://github.com/example/site",
      icon: null,
      color: null,
      created_at: stored,
    });
    expect(await db.get("SELECT role, created_at FROM project_members WHERE project_id = 'p2'")).toEqual({
      role: "admin",
      created_at: stored,
    });

    const read = await projects.findProject("p2");
    expect(read).toEqual({
      ...project({ createdAt: stored, updatedAt: stored }),
      workspaceName: "W1",
      icon: null,
      color: null,
      lastTaskNumber: 0,
      taskTreeVersion: 0,
    });
    expect(typeof read?.lastTaskNumber).toBe("number");
    expect(typeof read?.taskTreeVersion).toBe("number");
    expect((await projects.listProjects("w1")).map((one) => one.id).sort()).toEqual(["p1", "p2"]);

    await projects.updateProject("p2", {
      name: "Site" as Name,
      slug: "site",
      key: "SITE",
      taskKeysChanged: true,
      icon: "🚀",
      color: "teal",
      description: null,
      status: "paused",
      startsOn: null,
      dueOn: "2026-08-01" as CalendarDate,
      githubRepositoryUrl: null,
      updatedAt: "2026-06-02T00:00:00.000Z",
    });
    expect(await db.get("SELECT * FROM projects WHERE id = 'p2'")).toMatchObject({
      name: "Site",
      slug: "site",
      key: "SITE",
      icon: "🚀",
      color: "teal",
      description: null,
      status: "paused",
      starts_on: null,
      due_on: "2026-08-01",
      github_repository_url: null,
      updated_at: "2026-06-02 00:00:00",
    });
    expect(await projects.findProject("p2")).toMatchObject({ startsOn: null, dueOn: "2026-08-01", icon: "🚀" });
  });

  it("writes a milestone's fields to its columns and reads it back with its tasks counted", async () => {
    const milestones = createD1MilestoneRepository(db.env);
    const milestone: Milestone = {
      id: "m1",
      projectId: "p1",
      name: "Beta",
      dueOn: "2026-09-01" as CalendarDate,
      createdAt: now,
      updatedAt: now,
    };
    await milestones.create(milestone);
    expect(await db.get("SELECT * FROM task_milestones WHERE id = 'm1'")).toEqual({
      id: "m1",
      project_id: "p1",
      name: "Beta",
      // core's nameKey, written by the mapper: the database only keeps it unique per project.
      name_key: "beta",
      due_on: "2026-09-01",
      created_at: stored,
      updated_at: stored,
    });
    await db.exec(`
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('done', 'p1', 'Done', '#16a34a', 1, 1, 0);
      INSERT INTO tasks (id, project_id, title, status, milestone_id) VALUES
        ('t1', 'p1', 'One', 'done', 'm1'), ('t2', 'p1', 'Two', 'todo', 'm1');
    `);
    const [read] = await milestones.list("p1");
    expect(read).toEqual({ ...milestone, createdAt: stored, updatedAt: stored, taskCount: 2, doneCount: 1 });
    expect(typeof read?.taskCount).toBe("number");

    await milestones.update("m1", { name: "GA" as Name, dueOn: null, updatedAt: "2026-06-02T00:00:00.000Z" });
    expect(await db.get("SELECT name, name_key, due_on, updated_at FROM task_milestones WHERE id = 'm1'")).toEqual({
      name: "GA",
      name_key: "ga",
      due_on: null,
      updated_at: "2026-06-02 00:00:00",
    });
  });

  it("writes a category's fields to its columns and reads it back with its tasks counted", async () => {
    const categories = createD1TaskCategoryRepository(db.env);
    const category: TaskCategory = {
      id: "c1",
      projectId: "p1",
      name: "Design",
      color: "#9333ea",
      createdAt: now,
      updatedAt: now,
    };
    await categories.create(category);
    expect(await db.get("SELECT * FROM task_categories WHERE id = 'c1'")).toEqual({
      id: "c1",
      project_id: "p1",
      name: "Design",
      name_key: "design",
      color: "#9333ea",
      created_at: stored,
      updated_at: stored,
    });
    await db.exec(
      `INSERT INTO tasks (id, project_id, title, status, category_id) VALUES ('t1', 'p1', 'One', 'todo', 'c1');`,
    );
    const [read] = await categories.list("p1");
    expect(read).toEqual({ ...category, createdAt: stored, updatedAt: stored, taskCount: 1 });
    expect(typeof read?.taskCount).toBe("number");

    await categories.update("c1", { name: "Build" as Name, color: "#2563eb", updatedAt: "2026-06-02T00:00:00.000Z" });
    expect(await db.get("SELECT name, color, updated_at FROM task_categories WHERE id = 'c1'")).toEqual({
      name: "Build",
      color: "#2563eb",
      updated_at: "2026-06-02 00:00:00",
    });
  });

  it("reads the project's member list with the domain's names", async () => {
    await db.exec(`INSERT INTO project_members (project_id, user_id, role) VALUES ('p1', 'u2', 'viewer');`);
    const memberships = await createD1MemberRepository(db.env).listProjectMemberships("p1");
    expect(memberships.map(({ createdAt: _createdAt, ...membership }) => membership)).toEqual([
      { userId: "u1", email: "u1@example.com", name: "Uma", workspaceRole: "owner", projectRole: null },
      { userId: "u2", email: "u2@example.com", name: null, workspaceRole: "member", projectRole: "viewer" },
    ]);
    expect(typeof memberships[0]?.createdAt).toBe("string");
  });
});

describe("the project's mapper and presenter", () => {
  const row = {
    id: "p1",
    workspace_id: "w1",
    workspace_name: "W1",
    name: "P",
    slug: "p",
    key: "PF",
    icon: null,
    color: "teal",
    description: null,
    status: "active",
    starts_on: "2026-06-01",
    due_on: null,
    github_repository_url: null,
    created_at: stored,
    updated_at: stored,
    // PostgreSQL may give a number as text.
    last_task_number: "12",
    task_tree_version: 3,
  };

  it("reads counters given as text as numbers", () => {
    expect(projectFromRow(row)).toMatchObject({ workspaceId: "w1", lastTaskNumber: 12, taskTreeVersion: 3 });
  });

  it("gives back the JSON clients have always read: the row's keys, and the caller's role", () => {
    expect(presentProject({ ...projectFromRow(row), myRole: "admin" })).toEqual({
      ...row,
      last_task_number: 12,
      my_role: "admin",
    });
  });

  it("leaves out what a project made and not yet read back does not carry", () => {
    const json = presentProject(project());
    expect(Object.keys(json).sort()).toEqual(
      [
        "id",
        "workspace_id",
        "name",
        "slug",
        "key",
        "description",
        "status",
        "starts_on",
        "due_on",
        "github_repository_url",
        "created_at",
        "updated_at",
      ].sort(),
    );
  });

  it("shows milestones, categories and members with snake_case keys", () => {
    expect(
      presentMilestone({
        id: "m1",
        projectId: "p1",
        name: "Beta",
        dueOn: null,
        createdAt: now,
        updatedAt: now,
        taskCount: 2,
        doneCount: 1,
      }),
    ).toEqual({
      id: "m1",
      project_id: "p1",
      name: "Beta",
      due_on: null,
      created_at: now,
      updated_at: now,
      task_count: 2,
      done_count: 1,
    });
    expect(
      presentTaskCategory({
        id: "c1",
        projectId: "p1",
        name: "Design",
        color: "#9333ea",
        createdAt: now,
        updatedAt: now,
      }),
    ).toEqual({ id: "c1", project_id: "p1", name: "Design", color: "#9333ea", created_at: now, updated_at: now });
    const membership = projectMembershipFromRow({
      user_id: "u1",
      email: "u1@example.com",
      name: null,
      workspace_role: "admin",
      project_role: null,
      created_at: stored,
    });
    expect(membership).toEqual({
      userId: "u1",
      email: "u1@example.com",
      name: null,
      workspaceRole: "admin",
      projectRole: null,
      createdAt: stored,
    });
    expect(
      presentProjectMembers([
        { userId: "u1", email: "u1@example.com", name: null, role: "admin", workspaceRole: "admin", createdAt: stored },
      ]),
    ).toEqual([
      {
        user_id: "u1",
        email: "u1@example.com",
        name: null,
        role: "admin",
        workspace_role: "admin",
        created_at: stored,
      },
    ]);
  });
});

describe.each(testDialects)("the project's answers on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  const owner = { "CF-Access-Authenticated-User-Email": "owner@example.com" };

  async function api(method: string, path: string, body?: unknown) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { ...owner, ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
  });

  it("sends REST's camelCase keys for projects and members, as before", async () => {
    const created = await api("POST", "/api/workspaces/ws_demo/projects", { name: "Mobile", dueOn: "2027-01-31" });
    expect(created.status).toBe(201);
    expect(Object.keys(created.body).sort()).toEqual(
      [
        "id",
        "workspaceId",
        "name",
        "slug",
        "key",
        "description",
        "status",
        "startsOn",
        "dueOn",
        "githubRepositoryUrl",
        "createdAt",
        "updatedAt",
      ].sort(),
    );
    const read = await api("GET", `/api/projects/${created.body.id}`);
    expect(Object.keys(read.body).sort()).toEqual(
      [
        ...Object.keys(created.body),
        "workspaceName",
        "icon",
        "color",
        "lastTaskNumber",
        "taskTreeVersion",
        "myRole",
      ].sort(),
    );
    expect(read.body).toMatchObject({
      workspaceId: "ws_demo",
      dueOn: "2027-01-31",
      myRole: "admin",
      lastTaskNumber: 0,
    });
    const listed = await api("GET", "/api/workspaces/ws_demo/projects");
    expect(listed.body[0]).toEqual(read.body);

    const members = await api("GET", `/api/projects/${created.body.id}/members`);
    expect(members.body).toEqual([
      expect.objectContaining({ email: "owner@example.com", role: "admin", workspaceRole: "owner" }),
    ]);
    expect(Object.keys(members.body[0]).sort()).toEqual(
      ["userId", "email", "name", "role", "workspaceRole", "createdAt"].sort(),
    );
  });
});
