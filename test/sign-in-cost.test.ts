/**
 * What signing in costs on an ordinary request (every authenticated request signs in), and that the shortcut for
 * someone already admitted keeps what admission promises: a newly invited person joins on their next request, a
 * removed member is not added back, and taking access away takes effect at once.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { authenticateTokenCallerUseCase } from "../packages/core/src/application/usecases/manage-api-tokens";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { getOrCreateAccessUser } from "../packages/cloudflare/src/infrastructure/cloudflare/identity/access-user";
import { createApiTokenUseCasePorts } from "../packages/cloudflare/src/infrastructure/adapters";
import { createUserUseCasePorts } from "../packages/cloudflare/src/infrastructure/database/repositories/user-repository";
import { createTestDatabase, isWrite, type TestDatabase, testDialects } from "./support/databases";

const owner = "owner@example.com";

describe.each(testDialects)("what signing in costs, on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;

  const headers = (email: string | null): Record<string, string> =>
    email ? { "CF-Access-Authenticated-User-Email": email } : {};
  async function api(method: string, path: string, body?: unknown, email: string | null = owner) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { ...headers(email), ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }
  /** The statements one sign-in runs (a fresh request, as each request is). */
  async function signInCost(email: string | null) {
    db.statements.length = 0;
    await getOrCreateAccessUser(new Request("http://pf.test/api/me", { headers: headers(email) }), env);
    const statements = [...db.statements];
    return { queries: statements.length, writes: statements.filter(isWrite).length, statements };
  }
  const roleIn = async (workspaceId: string, email: string) =>
    (
      await db.get<{ role: string }>(
        "SELECT m.role FROM workspace_members m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ? AND u.email = ?",
        workspaceId,
        email,
      )
    )?.role ?? null;
  const invite = async (email: string) =>
    expect((await api("POST", "/api/workspaces/ws_demo/invitations", { email, role: "member" })).status).toBe(201);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api("GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
  });

  it("runs one read and writes nothing for a member signing in through Access", async () => {
    // Warm: the instance settings and the restore check are cached once someone is a member.
    await signInCost(owner);
    const cost = await signInCost(owner);
    // Before: 3 reads (the user; their open invitations; the count of every membership, for the first owner).
    expect(cost, cost.statements.join("\n")).toMatchObject({ queries: 1, writes: 0 });
    // A whole request: the same sign-in, then what the route reads (GET /api/me: 2 statements; before: 4).
    db.statements.length = 0;
    expect((await api("GET", "/api/me")).status).toBe(200);
    expect(db.statements.filter(isWrite)).toEqual([]);
    expect(db.statements.length).toBe(2);
  });

  it("writes nothing for the development user once they own the demo organization", async () => {
    env = { ...env, AUTH_MODE: "development" };
    const first = await signInCost(null);
    expect(await roleIn("ws_demo", "local@example.com")).toBe("owner");
    expect(first.writes).toBeGreaterThan(0);
    const cost = await signInCost(null);
    // Before: the user, then an INSERT ... ON CONFLICT DO NOTHING of the membership on every request.
    expect(cost, cost.statements.join("\n")).toMatchObject({ queries: 1, writes: 0 });
  });

  it("counts what a token caller (Remote MCP) costs", async () => {
    const created = await api("POST", "/api/workspaces/ws_demo/api-tokens", { name: "agent" });
    expect(created.status).toBe(201);
    const ports = createApiTokenUseCasePorts(env)!;
    const users = createUserUseCasePorts(env).users;
    const authenticate = () => authenticateTokenCallerUseCase(created.body.token, { ...ports, users });
    await authenticate();
    db.statements.length = 0;
    await authenticate();
    // The token, its user's membership, the user, and last_used_at (an UPDATE that changes a row at most every few
    // minutes). No admission: a token is never a sign-in.
    expect(db.statements.length).toBe(4);
    expect(db.statements.filter(isWrite).length).toBe(1);
  });

  it("admits a newly invited person on their next request, after requests that cost nothing", async () => {
    // Someone who signs in before any invitation belongs nowhere: they are checked on every request.
    expect((await api("GET", "/api/me", undefined, "new@example.com")).status).toBe(200);
    expect(await roleIn("ws_demo", "new@example.com")).toBeNull();
    await invite("new@example.com");
    expect((await api("GET", "/api/me", undefined, "new@example.com")).status).toBe(200);
    expect(await roleIn("ws_demo", "new@example.com")).toBe("member");
    const accepted = await db.get<{ count: number }>(
      "SELECT COUNT(*) AS count FROM audit_logs WHERE action = 'invitation.accept'",
    );
    expect(Number(accepted?.count)).toBe(1);
    // A member now: the next sign-in is the cheap one.
    expect(await signInCost("new@example.com")).toMatchObject({ queries: 1, writes: 0 });
  });

  it("does not add a removed member back, and refuses them at once", async () => {
    await invite("bob@example.com");
    await api("GET", "/api/me", undefined, "bob@example.com");
    expect(await roleIn("ws_demo", "bob@example.com")).toBe("member");
    expect((await api("GET", "/api/workspaces/ws_demo/members", undefined, "bob@example.com")).status).toBe(200);
    const bob = await db.get<{ id: string }>("SELECT id FROM users WHERE email = 'bob@example.com'");
    expect((await api("DELETE", `/api/workspaces/ws_demo/members/${bob?.id}`)).status).toBeLessThan(300);

    // The very next request is refused, and signing in again does not make them a member.
    expect((await api("GET", "/api/workspaces/ws_demo/members", undefined, "bob@example.com")).status).not.toBe(200);
    expect(await roleIn("ws_demo", "bob@example.com")).toBeNull();
    const cost = await signInCost("bob@example.com");
    expect(cost.writes).toBe(0);
    expect(await roleIn("ws_demo", "bob@example.com")).toBeNull();
  });

  it("does not make a later person first owner, nor add a member to another organization's invitation", async () => {
    await db.exec(`
      INSERT INTO workspaces (id, name) VALUES ('ws_other', 'Other');
      INSERT INTO workspace_invitations (id, workspace_id, email, role, token_hash, invited_by_user_id, expires_at)
      SELECT 'inv_other', 'ws_other', '${owner}', 'member', 'hash_other', id, '2999-01-01T00:00:00.000Z' FROM users WHERE email = '${owner}';
    `);
    // A member accepts another organization's invitation on its page, never by signing in.
    expect(await signInCost(owner)).toMatchObject({ writes: 0 });
    expect(await roleIn("ws_other", owner)).toBeNull();
    // A stranger signs in and becomes nobody's owner.
    await api("GET", "/api/me", undefined, "stranger@example.com");
    expect(await roleIn("ws_demo", "stranger@example.com")).toBeNull();
  });
});
