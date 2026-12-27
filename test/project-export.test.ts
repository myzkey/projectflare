import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe.each(testDialects)("project export on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function api(path: string, email = "owner@example.com", method = "GET", headers: Record<string, string> = {}) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { "CF-Access-Authenticated-User-Email": email, ...headers },
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a'), ('prj_b', 'ws_demo', 'B', 'b');
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('todo', 'prj_a', 'Todo', '#64748b', 1, 0, 0);
    INSERT INTO tasks (id, project_id, title, status) VALUES
      ('tsk_1', 'prj_a', 'One', 'todo'), ('tsk_2', 'prj_a', 'Two', 'todo'), ('tsk_3', 'prj_a', 'Three', 'todo'),
      ('tsk_b', 'prj_b', 'Elsewhere', 'todo');
    INSERT INTO task_comments (id, task_id, body) VALUES ('cmt_1', 'tsk_1', 'Hi'), ('cmt_b', 'tsk_b', 'Not here');
    INSERT INTO task_dependencies (task_id, depends_on_task_id) VALUES ('tsk_2', 'tsk_1');
    INSERT INTO wiki_pages (id, project_id, title, slug, body_markdown) VALUES ('wp_1', 'prj_a', 'Guide', 'guide', '# Guide');
  `);
  });

  it("describes the export: format, versions and the project's counts", async () => {
    const { status, body } = await api("/api/projects/prj_a/export", "owner@example.com", "POST");
    expect(status).toBe(200);
    expect(body).toMatchObject({ format: "projectflare-project-export", formatVersion: 1, projectId: "prj_a" });
    expect(body.counts).toMatchObject({ project: 1, tasks: 3, comments: 1, dependencies: 1, wikiPages: 1 });
  });

  it("gives a kind's rows of this project only, in pages by id", async () => {
    const first = await api("/api/projects/prj_a/export/rows?kind=tasks&limit=2");
    expect(first.body.rows.map((row: any) => row.id)).toEqual(["tsk_1", "tsk_2"]);
    expect(first.body.next).toBe("tsk_2");
    const second = await api(`/api/projects/prj_a/export/rows?kind=tasks&limit=2&after=${first.body.next}`);
    expect(second.body.rows.map((row: any) => row.id)).toEqual(["tsk_3"]);
    expect(second.body.next).toBeNull();

    const comments = await api("/api/projects/prj_a/export/rows?kind=comments");
    expect(comments.body.rows.map((row: any) => row.body)).toEqual(["Hi"]);
    const members = await api("/api/projects/prj_a/export/rows?kind=members");
    expect(members.body.next).toBeNull();
    expect((await api("/api/projects/prj_a/export/rows?kind=users")).status).toBe(400);
  });

  it("is started by a POST from the app itself, not by a link or an image in Markdown", async () => {
    const audits = () => db.all("SELECT id FROM audit_logs WHERE action = 'project.export'");
    // What an <img src="/api/projects/prj_a/export"> in a task or comment makes the browser send.
    const image = { "sec-fetch-site": "same-origin", "sec-fetch-mode": "no-cors", "sec-fetch-dest": "image" };
    expect((await api("/api/projects/prj_a/export", "owner@example.com", "GET", image)).status).toBe(404);
    const crossSite = { "sec-fetch-site": "cross-site", "content-type": "application/json" };
    expect((await api("/api/projects/prj_a/export", "owner@example.com", "POST", crossSite)).status).toBe(403);
    expect(await audits()).toHaveLength(0);
    const app = { "sec-fetch-site": "same-origin", "sec-fetch-dest": "empty", "content-type": "application/json" };
    expect((await api("/api/projects/prj_a/export", "owner@example.com", "POST", app)).status).toBe(200);
    expect(await audits()).toHaveLength(1);
  });

  it("is for the project's admins only", async () => {
    await db.exec(`
    INSERT INTO users (id, email, name) VALUES ('usr_v', 'viewer@example.com', 'Viewer');
    INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_v', 'member');
    INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_a', 'usr_v', 'editor');
  `);
    expect((await api("/api/projects/prj_a/export", "viewer@example.com", "POST")).status).toBe(403);
    expect((await api("/api/projects/prj_a/export/rows?kind=tasks", "viewer@example.com")).status).toBe(403);
  });
});
