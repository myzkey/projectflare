/**
 * GET /api/workspaces/:id/tasks/by-key: the tasks a document's references (PF-12) name, only those the caller can
 * see, on D1 and PostgreSQL (docs/architecture.md, "Task references").
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createD1MemberRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/member-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { callApi, signIn } from "./support/api";
import { seedMembers, seedProjects } from "./support/seed";

describe.each(testDialects)("task references by key on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  const get = (email: string, path: string) => callApi(env, path, { email });
  const byKey = (keys: string, email = "dev@example.com", workspaceId = "ws_demo") =>
    get(email, `/api/workspaces/${workspaceId}/tasks/by-key?keys=${encodeURIComponent(keys)}`);
  const createTask = async (projectId: string, title: string) => {
    const created = await callApi(env, `/api/projects/${projectId}/tasks`, { method: "POST", body: { title } });
    expect(created.status).toBe(201);
    return created.body as { id: string; taskKey: string };
  };

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await signIn(env);
    await seedProjects(
      db,
      { id: "prj_pf", name: "Platform", slug: "platform", key: "PF" },
      { id: "prj_web", name: "Website", slug: "website", key: "WEB" },
      { id: "prj_sec", name: "Secret", slug: "secret", key: "SEC" },
    );
    await seedMembers(db, {
      id: "usr_dev",
      email: "dev@example.com",
      name: "Dev",
      projects: { prj_pf: "editor", prj_web: "viewer" },
    });
  });

  it("gives the tasks the keys name, case ignored, with only what a reference shows", async () => {
    const first = await createTask("prj_pf", "Ship the release");
    await createTask("prj_pf", "Second");
    const web = await createTask("prj_web", "Landing page");
    const response = await byKey("pf-1,WEB-1,PF-1,PF-99");
    expect(response.status).toBe(200);
    const tasks = [...response.body.tasks].sort((a, b) => a.taskKey.localeCompare(b.taskKey));
    expect(tasks).toEqual([
      {
        id: first.id,
        projectId: "prj_pf",
        taskKey: "PF-1",
        title: "Ship the release",
        status: "todo",
        // A seeded project has no statuses of its own yet (it uses the starting ones): the app names "todo" itself.
        statusName: null,
        statusIsDone: null,
      },
      expect.objectContaining({ id: web.id, taskKey: "WEB-1", title: "Landing page" }),
    ]);
    // Nothing of the task beyond that (its description, assignee, tags...).
    expect(Object.keys(tasks[0]).sort()).toEqual(
      ["id", "projectId", "status", "statusIsDone", "statusName", "taskKey", "title"].sort(),
    );
  });

  it("leaves out tasks of projects the caller cannot open, as if they did not exist", async () => {
    await createTask("prj_sec", "Hidden");
    const own = await createTask("prj_pf", "Visible");
    const response = await byKey("SEC-1,PF-1");
    expect(response.status).toBe(200);
    expect(response.body.tasks.map((task: { id: string }) => task.id)).toEqual([own.id]);
    // The owner (an admin of the organization) sees every project.
    expect((await byKey("SEC-1", "owner@example.com")).body.tasks).toHaveLength(1);
    // Outside the organization: 404, as for any of its routes.
    expect((await byKey("PF-1", "stranger@example.com")).status).toBe(404);
  });

  it("reads keys of the organization asked for only, not another one's with the same key", async () => {
    const own = await createTask("prj_pf", "Ours");
    await db.exec("INSERT INTO workspaces (id, name) VALUES ('ws_other', 'Other')");
    await seedProjects(db, {
      id: "prj_other_pf",
      name: "Other PF",
      slug: "other-pf",
      key: "PF",
      workspaceId: "ws_other",
    });
    const owner = await get("owner@example.com", "/api/me");
    await createD1MemberRepository(env).addWorkspaceMember("ws_other", owner.body.id, "owner");
    const theirs = await createTask("prj_other_pf", "Theirs");
    expect(theirs.taskKey).toBe("PF-1");

    const ours = await byKey("PF-1", "owner@example.com");
    expect(ours.body.tasks.map((task: { id: string }) => task.id)).toEqual([own.id]);
    const other = await byKey("PF-1", "owner@example.com", "ws_other");
    expect(other.body.tasks.map((task: { id: string }) => task.id)).toEqual([theirs.id]);
    // Dev is not in the other organization.
    expect((await byKey("PF-1", "dev@example.com", "ws_other")).status).toBe(404);
  });

  it("takes at most 50 keys and refuses what is not a key", async () => {
    await createTask("prj_pf", "One");
    const fifty = Array.from({ length: 50 }, (_, index) => `PF-${index + 1}`);
    const atLimit = await byKey(fifty.join(","));
    expect(atLimit.status).toBe(200);
    expect(atLimit.body.tasks).toHaveLength(1);
    // Repeats count once.
    expect((await byKey([...fifty, "pf-1", "PF-2"].join(","))).status).toBe(200);
    for (const keys of [[...fifty, "PF-51"].join(","), "PF-1,not-a-key", "PF-0", "#12"]) {
      const response = await byKey(keys);
      expect([keys.slice(0, 20), response.status, response.body.error, response.body.field]).toEqual([
        keys.slice(0, 20),
        400,
        "invalid_task_keys",
        "keys",
      ]);
    }
    // No keys: none.
    expect((await byKey("")).body).toEqual({ tasks: [] });
    expect((await get("dev@example.com", "/api/workspaces/ws_demo/tasks/by-key")).body).toEqual({ tasks: [] });
  });

  it("is not the task-by-key route", async () => {
    const task = await createTask("prj_pf", "One");
    expect((await get("dev@example.com", "/api/workspaces/ws_demo/tasks/PF-1")).body).toMatchObject({ id: task.id });
  });
});
