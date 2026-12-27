import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

describe.each(testDialects)("task templates on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  async function api(method: string, path: string, body?: unknown, email = "owner@example.com") {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { "CF-Access-Authenticated-User-Email": email, "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
    await db.exec(`
    INSERT INTO projects (id, workspace_id, name, slug) VALUES ('prj_a', 'ws_demo', 'A', 'a'), ('prj_b', 'ws_demo', 'B', 'b');
    INSERT INTO task_categories (id, project_id, name) VALUES ('cat_bug', 'prj_a', 'Bug'), ('cat_other', 'prj_b', 'Other');
  `);
  });

  it("adds, lists in order, changes, reorders and deletes templates", async () => {
    const bug = await api("POST", "/api/projects/prj_a/task-templates", {
      name: " Bug report ",
      title: "Bug: ",
      description: "## Steps\n\n1. ",
      priority: "high",
      categoryId: "cat_bug",
      tags: ["bug", " ui ", "bug"],
    });
    expect(bug).toMatchObject({
      status: 201,
      body: { name: "Bug report", title: "Bug: ", priority: "high", categoryId: "cat_bug", categoryName: "Bug" },
    });
    expect(bug.body.tags).toEqual(["bug", "ui"]);
    const release = (await api("POST", "/api/projects/prj_a/task-templates", { name: "Release" })).body;
    expect(release).toMatchObject({ priority: null, categoryId: null, tags: [], position: 2 });

    const names = async () =>
      (await api("GET", "/api/projects/prj_a/task-templates")).body.map((item: any) => item.name);
    expect(await names()).toEqual(["Bug report", "Release"]);

    // Only what is sent changes.
    const changed = await api("PATCH", `/api/projects/prj_a/task-templates/${bug.body.id}`, { priority: "" });
    expect(changed.body).toMatchObject({ name: "Bug report", priority: null, categoryId: "cat_bug" });

    expect(
      (await api("PUT", "/api/projects/prj_a/task-templates/order", { ids: [release.id, bug.body.id] })).status,
    ).toBe(200);
    expect(await names()).toEqual(["Release", "Bug report"]);
    // The order must name every template once.
    const partial = await api("PUT", "/api/projects/prj_a/task-templates/order", { ids: [release.id] });
    expect(partial.body.error).toBe("template_order_invalid");

    expect((await api("DELETE", `/api/projects/prj_a/task-templates/${release.id}`)).status).toBe(204);
    expect(await names()).toEqual(["Bug report"]);
  });

  it("refuses a missing name, an unknown priority and another project's category", async () => {
    expect((await api("POST", "/api/projects/prj_a/task-templates", { name: " " })).body.error).toBe(
      "template_name_required",
    );
    expect((await api("POST", "/api/projects/prj_a/task-templates", { name: "X", priority: "soon" })).body.error).toBe(
      "template_priority_invalid",
    );
    const other = await api("POST", "/api/projects/prj_a/task-templates", { name: "X", categoryId: "cat_other" });
    expect(other).toMatchObject({ status: 400, body: { error: "category_not_found" } });
  });

  it("refuses a tag longer than a task's tag", async () => {
    const tag = "t".repeat(50);
    const tooLong = await api("POST", "/api/projects/prj_a/task-templates", { name: "X", tags: `a, ${tag}x` });
    expect(tooLong).toMatchObject({ status: 400, body: { error: "template_tag_too_long" } });
    const fine = await api("POST", "/api/projects/prj_a/task-templates", { name: "X", tags: [tag] });
    expect(fine).toMatchObject({ status: 201, body: { tags: [tag] } });
    const changed = await api("PATCH", `/api/projects/prj_a/task-templates/${fine.body.id}`, { tags: [`${tag}x`] });
    expect(changed).toMatchObject({ status: 400, body: { error: "template_tag_too_long" } });
  });

  it("leaves a template in no category when its category is deleted", async () => {
    const template = (await api("POST", "/api/projects/prj_a/task-templates", { name: "Bug", categoryId: "cat_bug" }))
      .body;
    expect((await api("DELETE", "/api/projects/prj_a/categories/cat_bug")).status).toBe(204);
    const [after] = (await api("GET", "/api/projects/prj_a/task-templates")).body;
    expect(after).toMatchObject({ id: template.id, categoryId: null, categoryName: null });
  });

  it("keeps each project's templates to itself, and lets viewers only read them", async () => {
    const other = (await api("POST", "/api/projects/prj_b/task-templates", { name: "Elsewhere" })).body;
    expect((await api("PATCH", `/api/projects/prj_a/task-templates/${other.id}`, { name: "Mine" })).status).toBe(404);
    expect((await api("DELETE", `/api/projects/prj_a/task-templates/${other.id}`)).status).toBe(404);
    expect((await api("GET", "/api/projects/prj_a/task-templates")).body).toEqual([]);

    await db.exec(`
    INSERT INTO users (id, email, name) VALUES ('usr_v', 'viewer@example.com', 'Viewer');
    INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_v', 'member');
    INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_a', 'usr_v', 'viewer');
  `);
    expect((await api("GET", "/api/projects/prj_a/task-templates", undefined, "viewer@example.com")).status).toBe(200);
    const refused = await api("POST", "/api/projects/prj_a/task-templates", { name: "X" }, "viewer@example.com");
    expect(refused.status).toBe(403);
  });
});
