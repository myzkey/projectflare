import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Name } from "../packages/core/src/domain/values";
import { parseWikiSlug, wikiSlugFrom, wikiSlugMaxLength } from "../packages/core/src/domain/wiki";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import {
  resolveTaskCategoryId,
  resolveTaskMilestoneId,
} from "../packages/cloudflare/src/infrastructure/database/repositories/task-metadata";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { postgresServer } from "./support/postgres";

describe("wiki slugs in the domain", () => {
  it("makes a bounded slug from any title, never an empty one", () => {
    expect(wikiSlugFrom("Release Notes")).toBe("release-notes");
    expect(wikiSlugFrom("  Café — déjà vu!  ")).toBe("cafe-deja-vu");
    expect(wikiSlugFrom("議事録")).toBe("page");
    expect(wikiSlugFrom("!!!")).toBe("page");
    const long = wikiSlugFrom("word ".repeat(200));
    expect(long.length).toBeLessThanOrEqual(wikiSlugMaxLength - 6);
    expect(long).not.toMatch(/-$/);
  });

  it("makes a sent slug into a slug, and refuses one that keeps nothing or is not text", () => {
    expect(parseWikiSlug(" Getting Started ", { field: "slug" })).toBe("getting-started");
    expect(() => parseWikiSlug("日本語", { field: "slug" })).toThrow(
      expect.objectContaining({ code: "wiki_slug_invalid" }),
    );
    expect(() => parseWikiSlug("a\u0000b", { field: "slug" })).toThrow(
      expect.objectContaining({ code: "invalid_text" }),
    );
    expect(() => parseWikiSlug(12, { field: "slug" })).toThrow(expect.objectContaining({ status: 400 }));
  });
});

describe.each(testDialects)("domain integrity on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function api(method: string, path: string, body?: unknown) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: {
          "CF-Access-Authenticated-User-Email": "owner@example.com",
          ...(body === undefined ? {} : { "content-type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }
  const count = async (table: string) =>
    Number((await db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE project_id = 'prj_d'`))?.n);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('prj_d', 'ws_demo', 'D', 'd', 'DOM');
      INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
        ('todo', 'prj_d', 'Todo', '#64748b', 1, 0, 0), ('done', 'prj_d', 'Done', '#16a34a', 2, 1, 0);
      INSERT INTO task_categories (id, project_id, name, color) VALUES ('cat_design', 'prj_d', 'Design', '#000000');
      INSERT INTO task_milestones (id, project_id, name) VALUES ('ms_beta', 'prj_d', 'Beta');
    `);
  });

  it("C1: numbers a page whose title gives a slug another page has, and refuses a taken slug sent on purpose", async () => {
    const create = (body: Record<string, unknown>) => api("POST", "/api/projects/prj_d/wiki", body);
    const first = await create({ title: "Notes" });
    const second = await create({ title: "notes!" });
    const third = await create({ title: "NOTES" });
    expect([first.status, second.status, third.status]).toEqual([201, 201, 201]);
    expect([first.body.slug, second.body.slug, third.body.slug]).toEqual(["notes", "notes-2", "notes-3"]);
    expect((await create({ title: "会議" })).body.slug).toBe("page");
    expect((await create({ title: "メモ" })).body.slug).toBe("page-2");
    const long = await create({ title: "x".repeat(500) });
    expect(long.status).toBe(201);
    expect(long.body.slug.length).toBeLessThanOrEqual(wikiSlugMaxLength);

    expect(await create({ title: "Other", slug: "Notes" })).toMatchObject({
      status: 409,
      body: { error: "wiki_slug_taken" },
    });
    expect((await create({ title: "Other", slug: "???" })).body.error).toBe("wiki_slug_invalid");
    expect((await create({ title: "Other", slug: "Getting Started" })).body.slug).toBe("getting-started");

    // An update keeps the slug (also renamed, or sent back as it is), and refuses another page's.
    const renamed = await api("PATCH", `/api/wiki/${second.body.id}`, { title: "Renamed", slug: "notes-2" });
    expect(renamed).toMatchObject({ status: 200, body: { slug: "notes-2", title: "Renamed" } });
    expect(await api("PATCH", `/api/wiki/${second.body.id}`, { slug: "notes" })).toMatchObject({
      status: 409,
      body: { error: "wiki_slug_taken" },
    });
    expect((await api("PATCH", `/api/wiki/${second.body.id}`, { slug: "Fresh Name" })).body.slug).toBe("fresh-name");

    // A slug older rules made is kept as it is when the page is saved.
    await db.exec(
      "INSERT INTO wiki_pages (id, project_id, title, slug, body_markdown) VALUES ('wp_old', 'prj_d', 'Old', 'Old_Slug', '')",
    );
    const old = await api("PATCH", "/api/wiki/wp_old", { title: "Old", slug: "Old_Slug", bodyMarkdown: "edited" });
    expect(old).toMatchObject({ status: 200, body: { slug: "Old_Slug", bodyMarkdown: "edited" } });
  });

  it("C2: a refused task makes no category or milestone by name", async () => {
    const refused = [
      { title: "Dates", startsOn: "2026-05-02", dueOn: "2026-05-01" },
      { title: "Status", status: "missing" },
      { title: "Assignee", assigneeUserId: "usr_nobody" },
      { title: "Link", external_url: "javascript:alert(1)" },
      { title: "x".repeat(501) },
    ];
    for (const body of refused) {
      const response = await api("POST", "/api/projects/prj_d/tasks", {
        ...body,
        categoryName: "Orphan",
        milestoneName: "Orphan",
      });
      expect(response.status, JSON.stringify(response.body)).toBe(400);
    }
    const task = await api("POST", "/api/projects/prj_d/tasks", { title: "Fine" });
    expect(task.status).toBe(201);
    const update = await api("PATCH", `/api/tasks/${task.body.id}`, {
      categoryName: "Orphan",
      milestoneName: "Orphan",
      status: "missing",
    });
    expect(update.status).toBe(400);
    expect(await count("task_categories")).toBe(1);
    expect(await count("task_milestones")).toBe(1);

    // Passing: made once, and found again.
    const made = await api("PATCH", `/api/tasks/${task.body.id}`, { categoryName: "Build", milestoneName: "v1" });
    expect(made.status).toBe(200);
    expect(await count("task_categories")).toBe(2);
    expect(await count("task_milestones")).toBe(2);
  });

  it("C3: a name that differs only by case is the project's category or milestone (task and CSV import)", async () => {
    const task = await api("POST", "/api/projects/prj_d/tasks", {
      title: "By task",
      categoryName: "design",
      milestoneName: " BETA ",
    });
    expect(task.body).toMatchObject({ categoryId: "cat_design", milestoneId: "ms_beta" });

    const imported = await api("POST", "/api/projects/prj_d/tasks/import", {
      importId: "import_case_0001",
      rows: [
        { line: 2, title: "One", category: "DESIGN", milestone: "beta" },
        { line: 3, title: "Two", category: "research", milestone: "v2" },
        { line: 4, title: "Three", category: "Research", milestone: "V2" },
        { line: 5, title: "Bad", category: "a\u0001b" },
      ],
    });
    expect(imported.status).toBe(200);
    expect(imported.body.rows.map((row: any) => row.result)).toEqual(["ok", "ok", "ok", "error"]);
    expect(imported.body.rows[3].errors).toEqual([{ field: "category", code: "invalid_text" }]);
    expect(imported.body.newCategories).toEqual(["research"]);
    expect(imported.body.newMilestones).toEqual(["v2"]);
    const categories = await db.all<{ name: string }>(
      "SELECT name FROM task_categories WHERE project_id = 'prj_d' ORDER BY name",
    );
    expect(categories.map((row) => row.name)).toEqual(["Design", "research"]);
    const one = await db.get<{ category_id: string; milestone_id: string }>(
      "SELECT category_id, milestone_id FROM tasks WHERE title = 'One'",
    );
    expect(one).toEqual({ category_id: "cat_design", milestone_id: "ms_beta" });
    const [two, three] = await db.all<{ category_id: string }>(
      "SELECT category_id FROM tasks WHERE title IN ('Two', 'Three') ORDER BY title DESC",
    );
    expect(two?.category_id).toBe(three?.category_id);

    // The category route refuses a second name that differs only by case.
    expect(await api("POST", "/api/projects/prj_d/categories", { name: "DESIGN" })).toMatchObject({
      status: 409,
      body: { error: "category_name_taken" },
    });
  });

  it("C5: a name made by another request in between gives its row, never a constraint error", async () => {
    const now = "2026-01-01T00:00:00.000Z";
    // As a second writer sees it: the name was not there when it looked, and is there when it inserts.
    const id = await resolveTaskCategoryId(env, "prj_d", "Design" as Name, now);
    expect(id).toBe("cat_design");
    expect(await resolveTaskMilestoneId(env, "prj_d", "Beta" as Name, null, now)).toBe("ms_beta");

    // Two at once (PGlite has one connection: there they run one after the other; a real server runs them at once).
    const atOnce = dialect === "d1" || postgresServer;
    const make = () => resolveTaskCategoryId(env, "prj_d", "Concurrent" as Name, now);
    const ids = atOnce ? await Promise.all([make(), make(), make()]) : [await make(), await make()];
    expect(new Set(ids).size).toBe(1);
    expect(await count("task_categories")).toBe(2);
    const made = () => resolveTaskMilestoneId(env, "prj_d", "Launch" as Name, "2026-06-01" as never, now);
    const milestoneIds = atOnce ? await Promise.all([made(), made()]) : [await made(), await made()];
    expect(new Set(milestoneIds).size).toBe(1);
    expect(await db.get("SELECT due_on FROM task_milestones WHERE name = 'Launch'")).toEqual({ due_on: "2026-06-01" });
  });
});
