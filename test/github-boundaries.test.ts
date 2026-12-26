import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const issue = (repository: string, number = 1) => `https://github.com/${repository}/issues/${number}`;
const secret = "github-test-secret";

/** Two organizations: A (projects pa, pa2) and B (project pb), each with its own owner. */
describe.each(testDialects)("GitHub links between organizations on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;

  const call = (email: string, method: string, path: string, body?: unknown) =>
    worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
        headers: { "CF-Access-Authenticated-User-Email": email, "content-type": "application/json" },
      }),
      env,
    );
  const link = (email: string, workspaceId: string, body: Record<string, unknown>) =>
    call(email, "POST", `/api/workspaces/${workspaceId}/github/repositories`, body);
  async function deliver(event: string, repository: string, payload: Record<string, unknown>, signedWith = secret) {
    const body = JSON.stringify({ repository: { full_name: repository }, ...payload });
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(signedWith),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const mac = Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body))).toString("hex");
    return worker.fetch(
      new Request("http://pf.test/api/github/webhook", {
        method: "POST",
        headers: { "x-github-event": event, "x-hub-signature-256": `sha256=${mac}` },
        body,
      }),
      env,
    );
  }
  const statusOf = async (id: string) => (await db.get("SELECT status FROM tasks WHERE id = ?", id))?.status;
  const merged = (...urls: string[]) => ({ pull_request: { state: "closed", merged: true, body: urls.join("\n") } });

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = { ...db.env, GITHUB_WEBHOOK_SECRET: secret } as Env;
    await call("a@example.com", "GET", "/api/me");
    await call("b@example.com", "GET", "/api/me");
    const b = await db.get("SELECT id FROM users WHERE email = 'b@example.com'");
    await db.exec(`
      INSERT INTO workspaces (id, name) VALUES ('ws_b', 'B');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_b', '${b?.id}', 'owner');
      INSERT INTO projects (id, workspace_id, name, slug) VALUES
        ('pa', 'ws_demo', 'A', 'pa'), ('pa2', 'ws_demo', 'A2', 'pa2'), ('pb', 'ws_b', 'B', 'pb');
    `);
    for (const project of ["pa", "pa2", "pb"]) {
      await db.exec(`
        INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived) VALUES
          ('todo', '${project}', 'Todo', '#000000', 1, 0, 0), ('done', '${project}', 'Done', '#000000', 2, 1, 0);
        INSERT INTO tasks (id, project_id, title, status, github_issue_url)
          VALUES ('t_${project}', '${project}', 'T', 'todo', '${issue("acme/app")}');
      `);
    }
  });

  it("refuses to link a repository to another organization's project", async () => {
    const response = await link("b@example.com", "ws_b", { projectId: "pa", owner: "evil", name: "repo" });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "project_not_found" });
    expect(await db.get("SELECT github_repository_url FROM projects WHERE id = 'pa'")).toEqual({
      github_repository_url: null,
    });
    expect(await db.all("SELECT id FROM github_repositories WHERE owner = 'evil'")).toEqual([]);
  });

  it("refuses a repository that another organization has linked, until it is unlinked there", async () => {
    expect((await link("a@example.com", "ws_demo", { projectId: "pa", owner: "acme", name: "app" })).status).toBe(201);
    const taken = await link("b@example.com", "ws_b", { projectId: "pb", owner: "Acme", name: "APP" });
    expect(taken.status).toBe(409);
    // Its own organization may move it to another project, and give it up.
    expect((await link("a@example.com", "ws_demo", { projectId: "pa2", owner: "acme", name: "app" })).status).toBe(201);
    expect((await link("a@example.com", "ws_demo", { projectId: null, owner: "acme", name: "app" })).status).toBe(201);
    expect((await link("b@example.com", "ws_b", { projectId: "pb", owner: "acme", name: "app" })).status).toBe(201);
  });

  it.each([
    [{ owner: "a/b", name: "c" }],
    [{ owner: "acme", name: "app", repositoryUrl: "javascript:alert(1)" }],
    [{ owner: "acme", name: "app", repositoryUrl: "https://" }],
  ])("refuses %j", async (body) => {
    expect((await link("a@example.com", "ws_demo", { projectId: "pa", ...body })).status).toBe(400);
  });

  it("moves tasks of the pull request's organization only, across its projects", async () => {
    await link("b@example.com", "ws_b", { projectId: "pb", owner: "bee", name: "web" });
    expect((await deliver("pull_request", "bee/web", merged(issue("acme/app")))).status).toBe(202);
    expect([await statusOf("t_pa"), await statusOf("t_pa2"), await statusOf("t_pb")]).toEqual(["todo", "todo", "done"]);

    await link("a@example.com", "ws_demo", { projectId: "pa", owner: "acme", name: "web" });
    await deliver("pull_request", "acme/web", merged(issue("acme/app")));
    expect([await statusOf("t_pa"), await statusOf("t_pa2")]).toEqual(["done", "done"]);
  });

  it("ignores a link to another organization's project stored by an older version", async () => {
    await db.exec(`
      INSERT INTO github_integrations (id, workspace_id) VALUES ('ghi_b', 'ws_b');
      INSERT INTO github_repositories (id, github_integration_id, project_id, owner, name, repository_url)
        VALUES ('ghr_b', 'ghi_b', 'pa', 'evil', 'repo', 'https://github.com/evil/repo');
    `);
    const issues = { issue: { title: "Planted", state: "open", html_url: issue("evil/repo") } };
    expect(((await (await deliver("issues", "evil/repo", issues)).json()) as { projectId: unknown }).projectId).toBe(
      null,
    );
    expect(await db.all("SELECT id FROM tasks WHERE title = 'Planted'")).toEqual([]);
  });

  it("lists a project's GitHub events to a viewer without the delivery's raw body", async () => {
    await call("viewer@example.com", "GET", "/api/me");
    const viewer = await db.get("SELECT id FROM users WHERE email = 'viewer@example.com'");
    await db.exec(`
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', '${viewer?.id}', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES ('pa', '${viewer?.id}', 'viewer');
    `);
    await link("a@example.com", "ws_demo", { projectId: "pa", owner: "acme", name: "app" });
    const push = {
      ref: "refs/heads/main",
      commits: [{ message: "Private change", author: { email: "dev@acme.test" } }],
    };
    expect((await deliver("push", "acme/app", push)).status).toBe(202);

    const response = await call("viewer@example.com", "GET", "/api/projects/pa/github/events");
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).not.toContain("dev@acme.test");
    expect(body).not.toContain("Private change");
    const events = JSON.parse(body) as Record<string, unknown>[];
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ eventType: "push.received" });
    expect(events[0]).not.toHaveProperty("payloadJson");
  });

  it("refuses a webhook that is not signed with the secret, and every webhook without one", async () => {
    expect((await deliver("issues", "acme/app", {}, "wrong")).status).toBe(401);
    env = { ...env, GITHUB_WEBHOOK_SECRET: undefined } as Env;
    expect((await deliver("issues", "acme/app", {})).status).toBe(503);
    expect(await db.all("SELECT id FROM webhook_events WHERE source = 'github' AND status = 'queued'")).toEqual([]);
  });
});
