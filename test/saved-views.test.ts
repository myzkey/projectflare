import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const state = (params: Record<string, string>) => ({ version: 1, params });

describe.each(testDialects)("saved views on %s", (dialect) => {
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
    INSERT INTO users (id, email, name) VALUES ('usr_e', 'editor@example.com', 'Editor'), ('usr_v', 'viewer@example.com', 'Viewer');
    INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', 'usr_e', 'member'), ('ws_demo', 'usr_v', 'member');
    INSERT INTO project_members (project_id, user_id, role) VALUES ('prj_a', 'usr_e', 'editor'), ('prj_a', 'usr_v', 'viewer');
  `);
  });

  it("keeps a view's name, layout and query, and lists one's own and the shared ones in order", async () => {
    const mine = await api("POST", "/api/projects/prj_a/views", {
      name: " My open tasks ",
      layout: "list",
      state: state({ filter: "open", assignee: "me", page: "3", sort: "due" }),
    });
    expect(mine).toMatchObject({
      status: 201,
      body: { name: "My open tasks", layout: "list", position: 1 },
    });
    // Only the known query names are kept: not the page.
    expect(mine.body.state).toEqual(state({ filter: "open", assignee: "me", sort: "due" }));
    const team = await api("POST", "/api/projects/prj_a/views", {
      name: "Team board",
      layout: "board",
      state: state({ group: "assignee" }),
      shared: true,
    });
    expect(team.body).toMatchObject({ ownerUserId: null, position: 1 });

    const list = (await api("GET", "/api/projects/prj_a/views")).body;
    expect(list.map((view: any) => view.name).sort()).toEqual(["My open tasks", "Team board"]);

    // Rename, another query, then move it among one's own.
    const second = (
      await api("POST", "/api/projects/prj_a/views", {
        name: "Overdue",
        layout: "list",
        state: state({ filter: "overdue" }),
      })
    ).body;
    const renamed = await api("PATCH", `/api/projects/prj_a/views/${mine.body.id}`, {
      name: "Mine",
      state: state({ filter: "review" }),
    });
    expect(renamed.body).toMatchObject({ name: "Mine", state: state({ filter: "review" }) });
    const order = await api("PUT", "/api/projects/prj_a/views/order", {
      shared: false,
      ids: [second.id, mine.body.id],
    });
    expect(order.status).toBe(200);
    const own = (await api("GET", "/api/projects/prj_a/views")).body.filter((view: any) => view.ownerUserId !== null);
    expect(own.map((view: any) => view.name)).toEqual(["Overdue", "Mine"]);
    expect((await api("PUT", "/api/projects/prj_a/views/order", { shared: false, ids: [second.id] })).body.error).toBe(
      "view_order_invalid",
    );

    expect((await api("DELETE", `/api/projects/prj_a/views/${second.id}`)).status).toBe(204);
  });

  it("refuses a missing name, an unknown layout and a state of another version", async () => {
    const post = (body: unknown) => api("POST", "/api/projects/prj_a/views", body);
    expect((await post({ name: "", layout: "list", state: state({}) })).body.error).toBe("view_name_required");
    expect((await post({ name: "X", layout: "table", state: state({}) })).body.error).toBe("view_layout_invalid");
    expect((await post({ name: "X", layout: "list", state: { version: 2, params: {} } })).body.error).toBe(
      "view_state_invalid",
    );
  });

  it("never shows one's own views to others, and lets only editors change the shared ones", async () => {
    const owners = (
      await api("POST", "/api/projects/prj_a/views", { name: "Owner's", layout: "list", state: state({}) })
    ).body;
    const shared = (
      await api("POST", "/api/projects/prj_a/views", { name: "Shared", layout: "list", state: state({}), shared: true })
    ).body;

    // The viewer sees the shared one only, cannot find the owner's, and cannot change the shared one.
    const viewer = "viewer@example.com";
    const seen = (await api("GET", "/api/projects/prj_a/views", undefined, viewer)).body;
    expect(seen.map((view: any) => view.name)).toEqual(["Shared"]);
    expect((await api("PATCH", `/api/projects/prj_a/views/${owners.id}`, { name: "Taken" }, viewer)).status).toBe(404);
    expect((await api("DELETE", `/api/projects/prj_a/views/${owners.id}`, undefined, viewer)).status).toBe(404);
    expect((await api("PATCH", `/api/projects/prj_a/views/${shared.id}`, { name: "No" }, viewer)).status).toBe(403);
    const share = await api(
      "POST",
      "/api/projects/prj_a/views",
      { name: "V", layout: "list", state: state({}), shared: true },
      viewer,
    );
    expect(share.status).toBe(403);
    // A viewer may keep views of their own.
    const own = await api(
      "POST",
      "/api/projects/prj_a/views",
      { name: "Viewer's", layout: "board", state: state({}) },
      viewer,
    );
    expect(own.status).toBe(201);
    expect((await api("PATCH", `/api/projects/prj_a/views/${own.body.id}`, { shared: true }, viewer)).status).toBe(403);

    // An editor changes the shared one, and may share their own.
    const editor = "editor@example.com";
    expect((await api("PATCH", `/api/projects/prj_a/views/${shared.id}`, { name: "Team" }, editor)).body.name).toBe(
      "Team",
    );
    const editors = (
      await api("POST", "/api/projects/prj_a/views", { name: "E", layout: "list", state: state({}) }, editor)
    ).body;
    const madeShared = await api("PATCH", `/api/projects/prj_a/views/${editors.id}`, { shared: true }, editor);
    expect(madeShared.body).toMatchObject({ ownerUserId: null });

    // Another project's views are not found through this one.
    const elsewhere = (await api("POST", "/api/projects/prj_b/views", { name: "B", layout: "list", state: state({}) }))
      .body;
    expect((await api("PATCH", `/api/projects/prj_a/views/${elsewhere.id}`, { name: "A" })).status).toBe(404);
  });

  it("removes a person's own views with them, and exports only the shared ones", async () => {
    await api("POST", "/api/projects/prj_a/views", { name: "Shared", layout: "list", state: state({}), shared: true });
    await api(
      "POST",
      "/api/projects/prj_a/views",
      { name: "Editor's", layout: "list", state: state({}) },
      "editor@example.com",
    );
    const rows = await api("GET", "/api/projects/prj_a/export/rows?kind=saved_views");
    expect(rows.body.rows.map((row: any) => row.name)).toEqual(["Shared"]);

    await db.exec(
      "DELETE FROM project_members WHERE user_id = 'usr_e'; DELETE FROM workspace_members WHERE user_id = 'usr_e'; DELETE FROM users WHERE id = 'usr_e';",
    );
    expect(await db.get("SELECT COUNT(*) AS count FROM saved_views WHERE name = 'Editor''s'")).toEqual({ count: 0 });
  });
});
