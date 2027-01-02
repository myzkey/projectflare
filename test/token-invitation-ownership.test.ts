import { beforeEach, describe, expect, it } from "vitest";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { revokeApiTokenUseCase } from "../packages/core/src/application/usecases/manage-api-tokens";
import type { ApiToken } from "../packages/core/src/domain/api-token";
import type { ApiTokenUseCasePorts } from "../packages/core/src/ports/api-tokens";
import { createApi, signIn } from "./support/api";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

// Whose an API token or an invitation is. The routes' policy lets any signed-in user ask ("apiTokens.revoke" and
// "invitations.manageOwn" are `user`): the use cases alone decide, so they are pinned here through the Worker.

const owner = "owner@example.com";
const admin = "admin@example.com";
const member = "member@example.com";
const colleague = "colleague@example.com";
/** Owns another organization and is a plain member of ws_demo. */
const guestAdmin = "guest-admin@example.com";
/** Owns another organization and belongs to no other. */
const otherAdmin = "other-admin@example.com";
const invited = "invited@example.com";

describe.each(testDialects)("whose tokens and invitations are, on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  const api = createApi(() => env);

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    await signIn(env, owner);
    await db.exec(`
      INSERT INTO workspaces (id, name) VALUES ('ws_other', 'Other');
      INSERT INTO users (id, email, name) VALUES
        ('usr_admin', '${admin}', 'Admin'), ('usr_member', '${member}', 'Member'),
        ('usr_colleague', '${colleague}', 'Colleague'), ('usr_guest', '${guestAdmin}', 'Guest'),
        ('usr_other', '${otherAdmin}', 'Other'), ('usr_invited', '${invited}', 'Invited');
      INSERT INTO workspace_members (workspace_id, user_id, role) VALUES
        ('ws_demo', 'usr_admin', 'admin'), ('ws_demo', 'usr_member', 'member'),
        ('ws_demo', 'usr_colleague', 'member'), ('ws_demo', 'usr_guest', 'member'),
        ('ws_other', 'usr_guest', 'owner'), ('ws_other', 'usr_other', 'owner');
    `);
  });

  describe("API tokens", () => {
    async function createToken(email: string, workspaceId = "ws_demo") {
      const created = await api("POST", `/api/workspaces/${workspaceId}/api-tokens`, { name: email }, email);
      if (created.status !== 201) throw new Error(`token not created: ${JSON.stringify(created.body)}`);
      return created.body.apiToken.id as string;
    }
    const revokedAt = async (tokenId: string) =>
      (await db.get<{ revoked_at: string | null }>("SELECT revoked_at FROM api_tokens WHERE id = ?", tokenId))
        ?.revoked_at;
    const listed = async (email: string, workspaceId = "ws_demo") => {
      const answer = await api("GET", `/api/workspaces/${workspaceId}/api-tokens`, undefined, email);
      return answer.status === 200 ? (answer.body as { name: string }[]).map((token) => token.name).sort() : answer;
    };

    it.each([
      ["another member", colleague],
      ["an admin of another organization who is a member here", guestAdmin],
      ["an admin of another organization", otherAdmin],
    ])("is not revoked by %s, who is told it does not exist", async (_who, email) => {
      const tokenId = await createToken(member);
      const answer = await api("DELETE", `/api/api-tokens/${tokenId}`, undefined, email);
      expect(answer).toEqual({ status: 404, body: { error: "token_not_found" } });
      // The same answer as for a token that is not there.
      expect(await api("DELETE", "/api/api-tokens/tok_missing", undefined, email)).toEqual(answer);
      expect(await revokedAt(tokenId)).toBeNull();
    });

    it.each([
      ["its creator", member],
      ["an admin of its organization", admin],
      ["an owner of its organization", owner],
    ])("is revoked by %s", async (_who, email) => {
      const tokenId = await createToken(member);
      const answer = await api("DELETE", `/api/api-tokens/${tokenId}`, undefined, email);
      expect(answer.status).toBe(200);
      expect(answer.body).toMatchObject({ id: tokenId, userId: "usr_member", revokedAt: expect.any(String) });
      // The answer gives the time that was stored.
      expect(await revokedAt(tokenId)).toBe(answer.body.revokedAt);
    });

    it("lists one's own tokens only, and everyone's to the organization's admins", async () => {
      for (const email of [owner, admin, member, colleague, guestAdmin]) await createToken(email);
      await createToken(guestAdmin, "ws_other");
      await createToken(otherAdmin, "ws_other");

      expect(await listed(member)).toEqual([member]);
      expect(await listed(colleague)).toEqual([colleague]);
      // An admin elsewhere is a member here: their own of this organization, and not the one made for the other.
      expect(await listed(guestAdmin)).toEqual([guestAdmin]);
      const everyone = [admin, colleague, guestAdmin, member, owner];
      expect(await listed(admin)).toEqual(everyone);
      expect(await listed(owner)).toEqual(everyone);
      // Each organization's list holds only its own tokens.
      expect(await listed(guestAdmin, "ws_other")).toEqual([guestAdmin, otherAdmin]);
      expect(await listed(otherAdmin)).toEqual({ status: 404, body: { error: "workspace_not_found" } });
      expect(await listed(owner, "ws_other")).toEqual({ status: 404, body: { error: "workspace_not_found" } });
    });
  });

  describe("invitations", () => {
    async function invite() {
      const created = await api("POST", "/api/workspaces/ws_demo/invitations", { email: invited, role: "member" });
      if (created.status !== 201) throw new Error(`not invited: ${JSON.stringify(created.body)}`);
      return {
        id: created.body.invitation.id as string,
        token: decodeURIComponent(new URL(created.body.inviteUrl).pathname.split("/").pop() as string),
      };
    }
    const stored = (id: string) =>
      db.get<{ token_hash: string; revoked_at: string | null; expires_at: string }>(
        "SELECT token_hash, revoked_at, expires_at FROM workspace_invitations WHERE id = ?",
        id,
      );

    it.each([
      ["a member who is no admin", member],
      ["an admin of another organization who is a member here", guestAdmin],
      ["an admin of another organization", otherAdmin],
    ])("is neither revoked nor sent again by %s, who is told it does not exist", async (_who, email) => {
      const invitation = await invite();
      const before = await stored(invitation.id);
      const notFound = { status: 404, body: { error: "invitation_not_found" } };
      expect(await api("DELETE", `/api/invitations/${invitation.id}`, undefined, email)).toEqual(notFound);
      expect(await api("POST", `/api/invitations/${invitation.id}/resend`, {}, email)).toEqual(notFound);
      // The same answers as for an invitation that is not there.
      expect(await api("DELETE", "/api/invitations/inv_missing", undefined, email)).toEqual(notFound);
      expect(await api("POST", "/api/invitations/inv_missing/resend", {}, email)).toEqual(notFound);
      // Still open, with the link it was sent with.
      expect(await stored(invitation.id)).toEqual(before);
      expect(before?.revoked_at).toBeNull();
      expect((await api("GET", `/api/invite/${invitation.token}`, undefined, invited)).status).toBe(200);
    });

    it("is sent again with a new link, and revoked, by an admin of its organization", async () => {
      const invitation = await invite();
      const before = await stored(invitation.id);
      const resent = await api("POST", `/api/invitations/${invitation.id}/resend`, {}, admin);
      expect(resent.status).toBe(200);
      expect(resent.body.invitation.id).toBe(invitation.id);
      expect((await stored(invitation.id))?.token_hash).not.toBe(before?.token_hash);
      // The first link stops working.
      expect((await api("GET", `/api/invite/${invitation.token}`, undefined, invited)).status).toBe(404);

      expect((await api("DELETE", `/api/invitations/${invitation.id}`, undefined, admin)).status).toBe(204);
      expect((await stored(invitation.id))?.revoked_at).toEqual(expect.any(String));
    });

    it("is not sent again once revoked", async () => {
      const invitation = await invite();
      expect((await api("DELETE", `/api/invitations/${invitation.id}`)).status).toBe(204);
      const closed = await stored(invitation.id);
      expect(await api("POST", `/api/invitations/${invitation.id}/resend`, {})).toEqual({
        status: 409,
        body: { error: "invitation_closed" },
      });
      expect(await stored(invitation.id)).toEqual(closed);
    });

    it("is not sent again once accepted", async () => {
      const invitation = await invite();
      expect((await api("POST", `/api/invite/${invitation.token}/accept`, {}, invited)).status).toBe(200);
      const closed = await stored(invitation.id);
      expect(await api("POST", `/api/invitations/${invitation.id}/resend`, {})).toEqual({
        status: 409,
        body: { error: "invitation_closed" },
      });
      expect(await stored(invitation.id)).toEqual(closed);
    });

    it("answers 404 for an invitation that is not there", async () => {
      const missing = { status: 404, body: { error: "invitation_not_found" } };
      expect(await api("DELETE", "/api/invitations/inv_missing")).toEqual(missing);
      expect(await api("POST", "/api/invitations/inv_missing/resend", {})).toEqual(missing);
    });
  });
});

describe("revoking an API token", () => {
  it("answers the time it stored, whatever the clock reads next, and the first time when revoked again", async () => {
    const token = { id: "tok_1", workspaceId: "ws_1", userId: "usr_1", revokedAt: null } as ApiToken;
    let stored: string | null = null;
    let tick = 0;
    const ports = {
      // A clock that has moved on each time it is read.
      clock: { now: () => `2026-12-08T00:00:00.00${++tick}Z` },
      tokens: {
        findById: async () => ({ ...token, revokedAt: stored }),
        revoke: async (_id: string, at: string) => void (stored = at),
      },
      access: { workspaceRole: async () => "member" },
    } as unknown as ApiTokenUseCasePorts;
    const actor = { user: { id: "usr_1" }, token: null };

    const revoked = await revokeApiTokenUseCase({ tokenId: "tok_1", actor }, ports);
    expect(stored).toBe("2026-12-08T00:00:00.001Z");
    expect(revoked.revokedAt).toBe(stored);
    const again = await revokeApiTokenUseCase({ tokenId: "tok_1", actor }, ports);
    expect(again.revokedAt).toBe("2026-12-08T00:00:00.001Z");
    expect(stored).toBe("2026-12-08T00:00:00.001Z");
  });
});
