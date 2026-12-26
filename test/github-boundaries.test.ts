import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const issue = (repository: string, number = 1) => `https://github.com/${repository}/issues/${number}`;
const secret = "github-test-secret";
type Repo = { owner: string; name: string };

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
  const merged = (author: string, ...urls: string[]) => ({
    action: "closed",
    pull_request: {
      state: "closed",
      merged: true,
      author_association: author,
      body: urls.map((url) => `Fixes ${url}`).join("\n"),
    },
  });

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

  it("refuses a repository that another organization holds, until it deletes its record", async () => {
    const created = await link("a@example.com", "ws_demo", { projectId: "pa", owner: "acme", name: "app" });
    expect(created.status).toBe(201);
    const taken = await link("b@example.com", "ws_b", { projectId: "pb", owner: "Acme", name: "APP" });
    expect(taken.status).toBe(409);
    expect(await taken.json()).toEqual({ error: "github_repository_linked_elsewhere" });
    // Its own organization may move it to another project, and link it to none: it still holds it then.
    expect((await link("a@example.com", "ws_demo", { projectId: "pa2", owner: "acme", name: "app" })).status).toBe(201);
    expect((await link("a@example.com", "ws_demo", { projectId: null, owner: "acme", name: "app" })).status).toBe(201);
    expect((await link("b@example.com", "ws_b", { projectId: "pb", owner: "acme", name: "app" })).status).toBe(409);
    expect((await link("b@example.com", "ws_b", { projectId: null, owner: "acme", name: "app" })).status).toBe(409);

    // Only its own organization deletes the record; then the other may link it.
    const { id } = (await created.json()) as { id: string };
    const path = `/api/workspaces/ws_b/github/repositories/${id}`;
    expect((await call("b@example.com", "DELETE", path)).status).toBe(404);
    expect((await call("a@example.com", "DELETE", `/api/workspaces/ws_demo/github/repositories/${id}`)).status).toBe(
      200,
    );
    expect((await link("b@example.com", "ws_b", { projectId: "pb", owner: "acme", name: "app" })).status).toBe(201);
  });

  it("does not let another organization take a repository recorded without a project", async () => {
    await link("a@example.com", "ws_demo", { owner: "acme", name: "payroll" });
    expect((await link("b@example.com", "ws_b", { projectId: "pb", owner: "acme", name: "payroll" })).status).toBe(409);
    const issues = { issue: { title: "Salaries", state: "open", html_url: issue("acme/payroll") } };
    expect(((await (await deliver("issues", "acme/payroll", issues)).json()) as { projectId: unknown }).projectId).toBe(
      null,
    );
    expect(await db.all("SELECT id FROM tasks WHERE title = 'Salaries'")).toEqual([]);
  });

  it("lets an organization keep changing a record that an older version let another organization have too", async () => {
    await db.exec(`
      INSERT INTO github_integrations (id, workspace_id) VALUES ('ghi_b', 'ws_b');
      INSERT INTO github_repositories (id, github_integration_id, project_id, owner, name, repository_url)
        VALUES ('ghr_b', 'ghi_b', NULL, 'acme', 'shared', 'https://github.com/acme/shared');
      INSERT INTO github_integrations (id, workspace_id) VALUES ('ghi_a', 'ws_demo');
      INSERT INTO github_repositories (id, github_integration_id, project_id, owner, name, repository_url)
        VALUES ('ghr_a', 'ghi_a', 'pa', 'acme', 'shared', 'https://github.com/acme/shared');
    `);
    expect((await link("a@example.com", "ws_demo", { projectId: "pa2", owner: "acme", name: "shared" })).status).toBe(
      201,
    );
    // Not to a project while the other links it to one.
    expect((await link("b@example.com", "ws_b", { projectId: "pb", owner: "acme", name: "shared" })).status).toBe(409);
  });

  it("lists to a member only the repositories of projects they can open", async () => {
    await call("member@example.com", "GET", "/api/me");
    const member = await db.get("SELECT id FROM users WHERE email = 'member@example.com'");
    await db.exec(`
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ('ws_demo', '${member?.id}', 'member');
      INSERT INTO project_members (project_id, user_id, role) VALUES ('pa', '${member?.id}', 'viewer');
    `);
    await link("a@example.com", "ws_demo", { projectId: "pa", owner: "acme", name: "app" });
    await link("a@example.com", "ws_demo", { projectId: "pa2", owner: "acme", name: "merger-plans" });
    await link("a@example.com", "ws_demo", { owner: "acme", name: "spare" });

    const names = async (email: string) =>
      ((await (await call(email, "GET", "/api/workspaces/ws_demo/github/repositories")).json()) as Repo[])
        .flatMap(({ owner, name }) => (owner === "acme" ? [name] : []))
        .sort();
    expect(await names("member@example.com")).toEqual(["app", "spare"]);
    expect(await names("a@example.com")).toEqual(["app", "merger-plans", "spare"]);
  });

  it("skips a retried event once its repository is linked to another project", async () => {
    await link("a@example.com", "ws_demo", { projectId: "pa", owner: "acme", name: "app" });
    const payload = JSON.stringify({
      action: "opened",
      repository: { full_name: "acme/app" },
      issue: { title: "Replayed", state: "open", html_url: issue("acme/app", 9) },
    });
    await db.exec(`
      INSERT INTO webhook_events (id, project_id, source, event_type, payload_json, status, error)
        VALUES ('ev_old', 'pa', 'github', 'issues.opened', '${payload}', 'failed', 'boom');
    `);
    await link("a@example.com", "ws_demo", { projectId: "pa2", owner: "acme", name: "app" });

    const retried = await call("a@example.com", "POST", "/api/projects/pa/webhook-events/ev_old/retry");
    expect(retried.status).toBe(200);
    expect(await retried.json()).toMatchObject({ status: "skipped", error: "repository_relinked" });
    expect(await db.all("SELECT id FROM tasks WHERE title = 'Replayed'")).toEqual([]);
  });

  it.each([
    [{ owner: "a/b", name: "c" }],
    [{ owner: "acme", name: "app", repositoryUrl: "javascript:alert(1)" }],
    [{ owner: "acme", name: "app", repositoryUrl: "https://" }],
  ])("refuses %j", async (body) => {
    expect((await link("a@example.com", "ws_demo", { projectId: "pa", ...body })).status).toBe(400);
  });

  it("moves tasks of the pull request's own repository and project only", async () => {
    // Another organization's repository: nothing here.
    await link("b@example.com", "ws_b", { projectId: "pb", owner: "bee", name: "web" });
    expect((await deliver("pull_request", "bee/web", merged("MEMBER", issue("acme/app")))).status).toBe(202);
    // Another repository of the same organization (a private one, linked to another project): nothing either.
    await link("a@example.com", "ws_demo", { projectId: "pa", owner: "acme", name: "web" });
    await deliver("pull_request", "acme/web", merged("MEMBER", issue("acme/app")));
    expect([await statusOf("t_pa"), await statusOf("t_pa2"), await statusOf("t_pb")]).toEqual(["todo", "todo", "todo"]);

    // The repository's own issue, by an outsider: nothing; by a member: the linked project's task only.
    await link("a@example.com", "ws_demo", { projectId: "pa2", owner: "acme", name: "app" });
    await deliver("pull_request", "acme/app", merged("CONTRIBUTOR", issue("acme/app")));
    expect([await statusOf("t_pa"), await statusOf("t_pa2"), await statusOf("t_pb")]).toEqual(["todo", "todo", "todo"]);
    expect(await db.all("SELECT status FROM webhook_events WHERE error = 'untrusted_pull_request_author'")).toEqual([
      { status: "skipped" },
    ]);
    await deliver("pull_request", "acme/app", merged("MEMBER", issue("acme/app")));
    expect([await statusOf("t_pa"), await statusOf("t_pa2"), await statusOf("t_pb")]).toEqual(["todo", "done", "todo"]);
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
