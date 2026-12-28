import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { maxOwnedWorkspaces } from "../packages/core/src/domain/project";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const owner = "owner@example.com";
const mallory = "mallory@example.com";
const bob = "bob@example.com";

describe.each(testDialects)("organizations and memberships on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;

  const call = (email: string, method: string, path: string, body?: unknown) =>
    worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { "CF-Access-Authenticated-User-Email": email, "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
    );
  const userId = async (email: string) =>
    (await db.get<{ id: string }>("SELECT id FROM users WHERE email = ?", email))?.id;
  const roleIn = async (workspaceId: string, email: string) =>
    (
      await db.get<{ role: string }>(
        "SELECT wm.role FROM workspace_members wm JOIN users u ON u.id = wm.user_id WHERE wm.workspace_id = ? AND u.email = ?",
        workspaceId,
        email,
      )
    )?.role ?? null;
  /** Mallory, an owner of another organization, invites `email` there; answers the invitation's token. */
  const malloryInvites = async (workspaceId: string, email: string) => {
    const response = await call(mallory, "POST", `/api/workspaces/${workspaceId}/invitations`, {
      email,
      role: "member",
    });
    expect(response.status).toBe(201);
    const { inviteUrl } = (await response.json()) as { inviteUrl: string };
    return decodeURIComponent(inviteUrl.split("/invite/")[1] ?? "");
  };

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    // The first sign-in owns ws_demo; Mallory owns an organization of her own; Bob is a member of ws_demo.
    await call(owner, "GET", "/api/me");
    await call(owner, "POST", "/api/workspaces/ws_demo/invitations", { email: bob, role: "member" });
    await call(bob, "GET", "/api/me");
    await call(mallory, "GET", "/api/me");
    await db.exec(`
      INSERT INTO workspaces (id, name) VALUES ('ws_mallory', 'Mallory Inc');
      INSERT INTO workspace_members (workspace_id, user_id, role)
        SELECT 'ws_mallory', id, 'owner' FROM users WHERE email = '${mallory}';
    `);
  });

  it("lists only the caller's organizations with their role, however many the instance has", async () => {
    const others = Array.from({ length: 30 }, (_, index) => `('ws_other_${index}', 'Other ${index}')`).join(", ");
    await db.exec(`INSERT INTO workspaces (id, name) VALUES ${others}`);
    const listed = (await (await call(bob, "GET", "/api/workspaces")).json()) as { id: string; myRole: string }[];
    expect(listed.map((workspace) => [workspace.id, workspace.myRole])).toEqual([["ws_demo", "member"]]);
    const me = (await (await call(mallory, "GET", "/api/me")).json()) as { workspaces: unknown[] };
    expect(me.workspaces).toEqual([{ id: "ws_mallory", name: "Mallory Inc", role: "owner" }]);
  });

  it("refuses an organization past the number one person may own", async () => {
    const id = await userId(mallory);
    const rows = Array.from({ length: maxOwnedWorkspaces - 2 }, (_, index) => index);
    await db.exec(`
      INSERT INTO workspaces (id, name) VALUES ${rows.map((index) => `('ws_m_${index}', 'M ${index}')`).join(", ")};
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES
        ${rows.map((index) => `('ws_m_${index}', '${id}', 'owner')`).join(", ")};
    `);
    // She owns one fewer than the limit: one more is made, the next is refused and nothing is left behind.
    expect((await call(mallory, "POST", "/api/workspaces", { name: "Last" })).status).toBe(201);
    const refused = await call(mallory, "POST", "/api/workspaces", { name: "One too many" });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({
      error: "workspace_limit_reached",
      limit: "ownedWorkspaces",
      max: maxOwnedWorkspaces,
    });
    expect(await db.get("SELECT id FROM workspaces WHERE name = 'One too many'")).toBeUndefined();
    // Others are not affected by her limit.
    expect((await call(owner, "POST", "/api/workspaces", { name: "Owner's second" })).status).toBe(201);
  });

  it("does not add someone who already belongs to an organization until they accept", async () => {
    const token = await malloryInvites("ws_mallory", bob);
    await call(bob, "GET", "/api/me");
    expect(await roleIn("ws_mallory", bob)).toBeNull();
    const me = (await (await call(bob, "GET", "/api/me")).json()) as { workspaces: { id: string }[] };
    expect(me.workspaces.map((workspace) => workspace.id)).toEqual(["ws_demo"]);

    // The invitation stays open for Bob to decide on its page.
    const preview = await call(bob, "GET", `/api/invite/${encodeURIComponent(token)}`);
    expect(await preview.json()).toMatchObject({ joined: false });
    expect((await call(bob, "POST", `/api/invite/${encodeURIComponent(token)}/accept`, {})).status).toBe(200);
    expect(await roleIn("ws_mallory", bob)).toBe("member");
  });

  it("still lets a newcomer join at sign-in", async () => {
    await malloryInvites("ws_mallory", "new@example.com");
    await call("new@example.com", "GET", "/api/me");
    expect(await roleIn("ws_mallory", "new@example.com")).toBe("member");
  });

  it("lets a member leave by themselves, but not the last owner", async () => {
    const token = await malloryInvites("ws_mallory", bob);
    await call(bob, "POST", `/api/invite/${encodeURIComponent(token)}/accept`, {});

    const left = await call(bob, "POST", "/api/workspaces/ws_mallory/leave", {});
    expect(left.status).toBe(204);
    expect(await roleIn("ws_mallory", bob)).toBeNull();
    expect(await roleIn("ws_demo", bob)).toBe("member");
    const audit = await db.get<{ actor_user_id: string; outcome: string }>(
      "SELECT actor_user_id, outcome FROM audit_logs WHERE workspace_id = 'ws_mallory' AND action = 'member.leave'",
    );
    expect(audit).toEqual({ actor_user_id: await userId(bob), outcome: "success" });

    // Not a member any more: the organization is not found. Its last owner cannot leave it.
    expect((await call(bob, "POST", "/api/workspaces/ws_mallory/leave", {})).status).toBe(404);
    const lastOwner = await call(mallory, "POST", "/api/workspaces/ws_mallory/leave", {});
    expect(lastOwner.status).toBe(409);
    expect(await lastOwner.json()).toMatchObject({ error: "last_owner" });
    expect(await roleIn("ws_mallory", mallory)).toBe("owner");
  });

  it("revokes the organization's open invitations for whoever leaves", async () => {
    // Bob belongs to ws_demo only; an invitation of ws_demo for him that is still open goes when he leaves.
    await db.exec(`
      INSERT INTO workspace_invitations (id, workspace_id, email, role, token_hash, invited_by_user_id, expires_at)
      SELECT 'inv_open', 'ws_demo', '${bob}', 'admin', 'hash_open', id, '2999-01-01T00:00:00.000Z' FROM users WHERE email = '${owner}';
    `);
    expect((await call(bob, "POST", "/api/workspaces/ws_demo/leave", {})).status).toBe(204);
    await call(bob, "GET", "/api/me");
    expect(await roleIn("ws_demo", bob)).toBeNull();
    expect(
      (
        await db.get<{ revoked_at: string | null }>(
          "SELECT revoked_at FROM workspace_invitations WHERE id = 'inv_open'",
        )
      )?.revoked_at,
    ).toBeTruthy();
  });
});
