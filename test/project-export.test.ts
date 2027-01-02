import { beforeEach, describe, expect, it } from "vitest";
import { inFileOrder } from "../apps/web/src/features/export-project/model/build-project-export";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { callApi, ownerEmail, signIn } from "./support/api";
import { seedMembers, seedProjects } from "./support/seed";

describe.each(testDialects)("project export on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  const api = (path: string, email = ownerEmail, method = "GET", headers: Record<string, string> = {}) =>
    callApi(env, path, { email, method, headers });

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await signIn(env);
    await seedProjects(db, { id: "prj_a", name: "A", slug: "a" }, { id: "prj_b", name: "B", slug: "b" });
    await db.exec(`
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

  /** A row as the app has it: the API's keys back in snake_case, as the app's client turns them. */
  const snake = (row: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), value]),
    );

  /** Every page of a kind, as the app reads them, and the rows in the order the file holds them. */
  async function allPages(kind: string, limit: number) {
    const pages: any[][] = [];
    let after: string | null = null;
    do {
      const query: string = new URLSearchParams({ kind, limit: String(limit), ...(after ? { after } : {}) }).toString();
      const { status, body } = await api(`/api/projects/prj_a/export/rows?${query}`);
      expect(status).toBe(200);
      expect(body.rows.length).toBeLessThanOrEqual(limit);
      pages.push(body.rows.map(snake));
      after = body.next;
    } while (after && pages.length < 100);
    return { pages, rows: inFileOrder(kind, pages.flat()) };
  }

  it("pages comments a task at a time, and the file holds each once in id order, as before", async () => {
    // Comment ids that do not follow their tasks' order; a task with no comments; an archived task's comments.
    await db.exec(`
    INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
      ('old', 'prj_a', 'Archived', '#64748b', 2, 1, 1);
    INSERT INTO tasks (id, project_id, title, status) VALUES ('tsk_0', 'prj_a', 'Quiet', 'todo'),
      ('tsk_4', 'prj_a', 'Archived', 'old');
    INSERT INTO task_comments (id, task_id, body, created_at) VALUES
      ('cmt_00', 'tsk_3', 'a', '2026-01-01'), ('cmt_01', 'tsk_1', 'b', '2026-01-02'),
      ('cmt_02', 'tsk_4', 'c', '2026-01-03'), ('cmt_03', 'tsk_1', 'd', '2026-01-04'),
      ('cmt_04', 'tsk_b', 'e', '2026-01-05'), ('cmt_05', 'tsk_1', 'f', '2026-01-06'),
      ('cmt_06', 'tsk_3', 'g', '2026-01-07'), ('cmt_07', 'tsk_1', 'h', '2026-01-08'),
      ('cmt_08', 'tsk_4', 'i', '2026-01-09'), ('cmt_09', 'tsk_1', 'j', '2026-01-10'),
      ('cmt_10', 'tsk_2', 'k', '2026-01-11'), ('cmt_11', 'tsk_1', 'l', '2026-01-12');
  `);
    // What the export held before: the project's comments ordered by id.
    const before = await db.all(
      "SELECT c.* FROM task_comments c JOIN tasks t ON t.id = c.task_id WHERE t.project_id = ? ORDER BY c.id",
      "prj_a",
    );
    expect(before).toHaveLength(12);

    const { pages, rows } = await allPages("comments", 4);
    expect(pages.length).toBeGreaterThan(2);
    // Within the API's pages: by task, then by id (tsk_1's seven comments cross a page boundary).
    const served = pages.flat().map((row) => `${row.task_id}/${row.id}`);
    expect(served).toEqual(served.slice().sort());
    expect(rows).toEqual(before);
  });

  it("goes on from where a page ended, also when its last comment was deleted in between", async () => {
    await db.exec(`
    INSERT INTO task_comments (id, task_id, body) VALUES ('cmt_2', 'tsk_1', 'b'), ('cmt_3', 'tsk_1', 'c'),
      ('cmt_4', 'tsk_2', 'd'), ('cmt_5', 'tsk_3', 'e');
  `);
    const first = await api("/api/projects/prj_a/export/rows?kind=comments&limit=2");
    expect(first.body.rows.map((row: any) => row.id)).toEqual(["cmt_1", "cmt_2"]);
    expect(JSON.parse(first.body.next)).toEqual(["tsk_1", "cmt_2"]);
    await db.exec("DELETE FROM task_comments WHERE id = 'cmt_2'");
    const rest = await api(
      `/api/projects/prj_a/export/rows?kind=comments&limit=10&after=${encodeURIComponent(first.body.next)}`,
    );
    expect(rest.body.rows.map((row: any) => row.id)).toEqual(["cmt_3", "cmt_4", "cmt_5"]);
    expect(rest.body.next).toBeNull();
    // A comment id alone is not a comments cursor.
    expect(await api("/api/projects/prj_a/export/rows?kind=comments&after=cmt_1")).toMatchObject({
      status: 400,
      body: { error: "invalid_export_cursor" },
    });
  });

  it("refuses a kind it does not export, and a cursor that is none, by name", async () => {
    for (const query of ["", "?kind=", "?kind=users", "?kind=TASKS", "?kind=tasks%20"]) {
      expect(await api(`/api/projects/prj_a/export/rows${query}`), query).toMatchObject({
        status: 400,
        body: { error: "invalid_export_kind" },
      });
    }
    for (const after of ["%5B%5D", "%7B%7D", "%5B1%2C2%5D", "not-json%5B"]) {
      expect(await api(`/api/projects/prj_a/export/rows?kind=comments&after=${after}`), after).toMatchObject({
        status: 400,
        body: { error: "invalid_export_cursor" },
      });
    }
  });

  it("pages events by id, each once and in the same order as before", async () => {
    const values = Array.from({ length: 11 }, (_, i) => {
      const task = ["tsk_3", "tsk_1", "tsk_2"][i % 3];
      return `('evt_${String(i).padStart(2, "0")}', '${task}', 'prj_a', 'status', 'op_${i}', '2026-01-01T00:00:${String(i).padStart(2, "0")}Z')`;
    });
    await db.exec(`
    INSERT INTO task_events (id, task_id, project_id, field, operation_id, occurred_at) VALUES ${values.join(", ")},
      ('evt_05b', 'tsk_b', 'prj_b', 'status', 'op_b', '2026-01-01T00:00:00Z');
  `);
    const before = await db.all("SELECT * FROM task_events WHERE project_id = ? ORDER BY id", "prj_a");
    const { pages, rows } = await allPages("events", 3);
    expect(pages).toHaveLength(4);
    expect(pages.flat()).toEqual(before);
    expect(rows).toEqual(before);
  });

  it("pages wiki pages and attachments by id, each once and in the same order as before", async () => {
    const pages = Array.from(
      { length: 10 },
      (_, i) => `('wp_${String(i).padStart(2, "0")}', 'prj_a', 'Page ${i}', 'page-${i}', '')`,
    );
    const files = Array.from({ length: 11 }, (_, i) => {
      const id = `att_${String(10 - i).padStart(2, "0")}`;
      return `('${id}', 'ws_demo', 'prj_a', 'k/${id}', '${id}.txt', 'task', 'tsk_${(i % 3) + 1}')`;
    });
    await db.exec(`
    INSERT INTO wiki_pages (id, project_id, title, slug, body_markdown) VALUES ${pages.join(", ")},
      ('wp_05b', 'prj_b', 'Elsewhere', 'elsewhere', '');
    INSERT INTO attachments (id, workspace_id, project_id, object_key, filename, attachable_type, attachable_id)
      VALUES ${files.join(", ")}, ('att_05b', 'ws_demo', 'prj_b', 'k/b', 'b.txt', 'task', 'tsk_b');
  `);
    for (const [kind, table, size] of [
      ["wiki_pages", "wiki_pages", 11],
      ["attachments", "attachments", 11],
    ] as const) {
      const before = await db.all(`SELECT * FROM ${table} WHERE project_id = ? ORDER BY id`, "prj_a");
      expect(before).toHaveLength(size);
      const { pages: served, rows } = await allPages(kind, 3);
      expect(served).toHaveLength(4);
      expect(served.flat()).toEqual(before);
      expect(rows).toEqual(before);
    }
  });

  it("pages wiki revisions a page at a time, and the file holds each once in id order, as before", async () => {
    // Revision ids that do not follow their pages' order; a page with no revisions; another project's revision.
    await db.exec(`
    INSERT INTO wiki_pages (id, project_id, title, slug, body_markdown) VALUES ('wp_0', 'prj_a', 'Quiet', 'quiet', ''),
      ('wp_2', 'prj_a', 'Two', 'two', ''), ('wp_3', 'prj_a', 'Three', 'three', ''),
      ('wp_b', 'prj_b', 'Elsewhere', 'elsewhere', '');
    INSERT INTO wiki_revisions (id, wiki_page_id, body_markdown, revision_number, created_at) VALUES
      ('rev_00', 'wp_3', 'a', 1, '2026-01-01'), ('rev_01', 'wp_1', 'b', 1, '2026-01-02'),
      ('rev_02', 'wp_2', 'c', 1, '2026-01-03'), ('rev_03', 'wp_1', 'd', 2, '2026-01-04'),
      ('rev_04', 'wp_b', 'e', 1, '2026-01-05'), ('rev_05', 'wp_1', 'f', 3, '2026-01-06'),
      ('rev_06', 'wp_3', 'g', 2, '2026-01-07'), ('rev_07', 'wp_1', 'h', 4, '2026-01-08'),
      ('rev_08', 'wp_2', 'i', 2, '2026-01-09'), ('rev_09', 'wp_1', 'j', 5, '2026-01-10'),
      ('rev_10', 'wp_1', 'k', 6, '2026-01-11');
  `);
    // What the export held before: the project's revisions ordered by id.
    const before = await db.all(
      "SELECT r.* FROM wiki_revisions r JOIN wiki_pages p ON p.id = r.wiki_page_id WHERE p.project_id = ? ORDER BY r.id",
      "prj_a",
    );
    expect(before).toHaveLength(10);

    const { pages, rows } = await allPages("wiki_revisions", 3);
    expect(pages).toHaveLength(4);
    // Within the API's pages: by page, then by id (wp_1's six revisions cross page boundaries).
    const served = pages.flat().map((row) => `${row.wiki_page_id}/${row.id}`);
    expect(served).toEqual(served.slice().sort());
    expect(rows).toEqual(before);

    // The cursor names the page; it goes on after a deleted revision, and a revision id alone is not one.
    const first = await api("/api/projects/prj_a/export/rows?kind=wiki_revisions&limit=2");
    expect(JSON.parse(first.body.next)).toEqual(["wp_1", "rev_03"]);
    await db.exec("DELETE FROM wiki_revisions WHERE id = 'rev_03'");
    const rest = await api(
      `/api/projects/prj_a/export/rows?kind=wiki_revisions&limit=3&after=${encodeURIComponent(first.body.next)}`,
    );
    expect(rest.body.rows.map((row: any) => row.id)).toEqual(["rev_05", "rev_07", "rev_09"]);
    expect((await api("/api/projects/prj_a/export/rows?kind=wiki_revisions&after=rev_01")).status).toBe(400);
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
    await seedMembers(db, { id: "usr_v", email: "viewer@example.com", name: "Viewer", projects: { prj_a: "editor" } });
    expect((await api("/api/projects/prj_a/export", "viewer@example.com", "POST")).status).toBe(403);
    expect((await api("/api/projects/prj_a/export/rows?kind=tasks", "viewer@example.com")).status).toBe(403);
  });
});
