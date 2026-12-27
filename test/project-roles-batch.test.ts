import { beforeEach, describe, expect, it } from "vitest";
import type { KyselyPlugin } from "kysely";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createD1MemberRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/member-repository";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

/**
 * The projects someone can open, with their role in each, read for all the projects at once: the routes the sidebar
 * reads on every page (the project list, my tasks, the roadmap and the task figures) cost the same number of
 * queries whatever the number of projects.
 */
describe.each(testDialects)("project roles read together, on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  let queries = 0;

  /** The env with every SQL statement counted in `queries`. */
  function counted(base: Env): Env {
    if (base.SQL) {
      const sql = base.SQL;
      const counter: KyselyPlugin = {
        transformQuery: (args) => (queries++, args.node),
        transformResult: async (args) => args.result,
      };
      return {
        ...base,
        SQL: {
          ...sql,
          db: sql.db.withPlugin(counter),
          batch: (list) => ((queries += list.length), sql.batch(list)),
        },
      };
    }
    const d1 = base.DB as D1Database;
    const DB = new Proxy(d1, {
      get(target, key) {
        if (key === "prepare") return (sql: string) => (queries++, target.prepare(sql));
        const value = Reflect.get(target, key);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    return { ...base, DB };
  }

  async function api(email: string, path: string) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, { headers: { "CF-Access-Authenticated-User-Email": email } }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  /** The statements one request runs. */
  async function queriesOf(email: string, path: string) {
    queries = 0;
    const response = await api(email, path);
    expect(response.status).toBe(200);
    return queries;
  }

  const ours = (projects: { id: string; myRole: string | null }[]) =>
    Object.fromEntries(
      projects.filter((project) => project.id.startsWith("prj_r_")).map((project) => [project.id, project.myRole]),
    );

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = counted(db.env);
    for (const email of ["owner@example.com", "dev@example.com", "stranger@example.com"]) {
      if ((await api(email, "/api/me")).status !== 200) throw new Error("sign-in failed");
    }
    const dev = (await db.get("SELECT id FROM users WHERE email = 'dev@example.com'")) as { id: string };
    await db.exec(`
      INSERT INTO workspaces (id, name) VALUES ('ws_r_other', 'Other');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', '${dev.id}', 'member');
      INSERT INTO projects (id, workspace_id, name, slug, key, status) VALUES
        ('prj_r_admin', 'ws_demo', 'Admin', 'r-admin', 'RAD', 'active'),
        ('prj_r_edit', 'ws_demo', 'Edit', 'r-edit', 'RED', 'active'),
        ('prj_r_view', 'ws_demo', 'View', 'r-view', 'RVI', 'active'),
        ('prj_r_archived', 'ws_demo', 'Archived', 'r-archived', 'RAR', 'archived'),
        ('prj_r_none', 'ws_demo', 'None', 'r-none', 'RNO', 'active'),
        ('prj_r_other', 'ws_r_other', 'Other', 'r-other', 'ROT', 'active');
      INSERT INTO project_members (project_id, user_id, role) VALUES
        ('prj_r_admin', '${dev.id}', 'admin'),
        ('prj_r_edit', '${dev.id}', 'editor'),
        ('prj_r_view', '${dev.id}', 'viewer'),
        ('prj_r_archived', '${dev.id}', 'editor'),
        ('prj_r_other', '${dev.id}', 'admin');
    `);
  });

  it("lists the projects each person can open with their role there", async () => {
    const dev = { prj_r_admin: "admin", prj_r_edit: "editor", prj_r_view: "viewer", prj_r_archived: "editor" };
    expect(ours((await api("dev@example.com", "/api/projects")).body)).toEqual(dev);
    expect(ours((await api("dev@example.com", "/api/workspaces/ws_demo/projects")).body)).toEqual(dev);
    // A project role in an organization they are no member of opens nothing.
    expect((await api("dev@example.com", "/api/workspaces/ws_r_other/projects")).status).toBe(404);

    // The organization's owner administers every project of it, archived ones too, and no other organization's.
    const owner = ours((await api("owner@example.com", "/api/projects")).body);
    expect(owner).toEqual({
      prj_r_admin: "admin",
      prj_r_edit: "admin",
      prj_r_view: "admin",
      prj_r_archived: "admin",
      prj_r_none: "admin",
    });

    expect((await api("stranger@example.com", "/api/projects")).body).toEqual([]);
  });

  it("counts tasks only in the projects one can open", async () => {
    await db.exec(`
      INSERT INTO tasks (id, project_id, title, status) VALUES
        ('tsk_r_1', 'prj_r_view', 'Seen', 'todo'), ('tsk_r_2', 'prj_r_none', 'Hidden', 'todo');
    `);
    const figures = (await api("dev@example.com", "/api/workspaces/ws_demo/task-figures")).body as {
      projectId: string;
    }[];
    const counted = figures.map((figure) => figure.projectId).filter((id) => id.startsWith("prj_r_"));
    expect(counted).toEqual(["prj_r_view"]);
    const all = (await api("dev@example.com", "/api/workspaces/ws_demo/tasks?assignee=any")).body.tasks as {
      id: string;
    }[];
    expect(all.map((task) => task.id).filter((id) => id.startsWith("tsk_r_"))).toEqual(["tsk_r_1"]);
  });

  it("reads where the user stands in many projects in one query, as one by one", async () => {
    const members = createD1MemberRepository(db.env);
    const dev = (await db.get("SELECT id FROM users WHERE email = 'dev@example.com'")) as { id: string };
    const ids = ["prj_r_admin", "prj_r_view", "prj_r_none", "prj_r_other", "prj_r_gone"];
    const together = await members.listProjectAccess(ids, dev.id);
    const oneByOne = await Promise.all(ids.map((id) => members.findProjectAccess(id, dev.id)));
    expect(Object.fromEntries(together.map(({ projectId, ...access }) => [projectId, access]))).toEqual(
      Object.fromEntries(ids.flatMap((id, index) => (oneByOne[index] ? [[id, oneByOne[index]]] : []))),
    );
    expect(together.map((row) => row.projectId).sort()).toEqual([
      "prj_r_admin",
      "prj_r_none",
      "prj_r_other",
      "prj_r_view",
    ]);
    expect(await members.listProjectAccess([], dev.id)).toEqual([]);
  });

  it("runs as many queries for 200 projects as for a few", async () => {
    const paths = [
      "/api/projects",
      "/api/workspaces/ws_demo/tasks",
      "/api/workspaces/ws_demo/tasks?assignee=any",
      "/api/workspaces/ws_demo/task-figures",
    ];
    const dev = (await db.get("SELECT id FROM users WHERE email = 'dev@example.com'")) as { id: string };
    const measure = async () => {
      const counts: Record<string, number> = {};
      for (const path of paths) {
        counts[`dev ${path}`] = await queriesOf("dev@example.com", path);
        counts[`owner ${path}`] = await queriesOf("owner@example.com", path);
      }
      return counts;
    };
    const few = await measure();
    // 200 more projects, the developer an editor of each.
    await db.exec(`
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 200)
      INSERT INTO projects (id, workspace_id, name, slug, key) SELECT 'prj_bulk_' || i, 'ws_demo', 'Bulk', 'bulk-' || i, 'BLK' || i FROM n;
      INSERT INTO project_members (project_id, user_id, role) SELECT id, '${dev.id}', 'editor' FROM projects WHERE id LIKE 'prj_bulk_%';
    `);
    expect((await api("dev@example.com", "/api/projects")).body.length).toBeGreaterThan(200);
    const many = await measure();
    console.info(`queries per request on ${dialect} (few projects / 200 more):`, few, many);
    expect(many).toEqual(few);
  });
});
