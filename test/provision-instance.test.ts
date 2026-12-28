import { describe, expect, it } from "vitest";
import {
  linkIdentityUseCase,
  provisionInstanceUseCase,
} from "../packages/core/src/application/usecases/provision-instance";
import type { WorkspaceRole } from "../packages/core/src/domain/access";
import type { AuditEntry } from "../packages/core/src/ports/audit";
import type { IdentityLinkPorts, ProvisioningPorts, ProvisioningRecord } from "../packages/core/src/ports/provisioning";

const issuer = "https://idp.example.com/";
const instance = { instanceId: "inst_a", issuer, workspaceId: "ws_demo" };
const owner = { issuer, subject: "owner-sub", email: "owner@example.com", name: "Owner" };

/** An instance in memory: its users, identities, members, provisioning record and audit log. */
function memory() {
  const users = new Map<string, { email: string; name: string }>();
  const identities = new Map<string, string>();
  const members = new Map<string, WorkspaceRole>();
  const audits: AuditEntry[] = [];
  const calls: string[] = [];
  let record: ProvisioningRecord | null = null;
  let nextId = 0;
  const key = (identity: { issuer: string; subject: string }) => `${identity.issuer} ${identity.subject}`;
  const findByIdentity = async (identity: { issuer: string; subject: string }) => {
    const id = identities.get(key(identity));
    const user = id ? users.get(id) : undefined;
    return id && user ? { id, ...user, belongsToOrganization: members.has(id) } : null;
  };
  const idOfEmail = (email: string) =>
    [...users].find(([, user]) => user.email.toLowerCase() === email.toLowerCase())?.[0] ?? null;
  const audit = { record: async (entry: AuditEntry) => void audits.push(entry) };
  const provisioning: ProvisioningPorts = {
    users: { findByIdentity, emailInUse: async (email) => idOfEmail(email) !== null },
    provisioning: {
      claim: async (claimed) => {
        record ??= claimed;
        return record;
      },
      ensureUser: async (user, identity) => {
        if (!users.has(user.id)) users.set(user.id, { email: user.email, name: user.name });
        if (!identities.has(key(identity))) identities.set(key(identity), user.id);
      },
      roleOf: async (_workspaceId, userId) => members.get(userId) ?? null,
      addOwner: async (workspaceId, userId) => {
        calls.push(`add ${workspaceId} ${userId}`);
        members.set(userId, "owner");
      },
      makeOwner: async (workspaceId, userId) => {
        calls.push(`promote ${workspaceId} ${userId}`);
        members.set(userId, "owner");
      },
    },
    userIds: { create: () => `usr_new${(nextId += 1)}` },
    audit,
  };
  const linking: IdentityLinkPorts = {
    users: {
      findByIdentity,
      userIdOfEmail: async (email) => idOfEmail(email),
      hasIdentityOf: async (userId, of) =>
        [...identities].some(([identity, id]) => id === userId && identity.startsWith(`${of} `)),
      link: async (identity, userId) => {
        if (!identities.has(key(identity))) identities.set(key(identity), userId);
      },
    },
    audit,
  };
  return {
    users,
    identities,
    members,
    audits,
    calls,
    provisioning,
    linking,
    setRecord: (value: ProvisioningRecord) => {
      record = value;
    },
  };
}

describe("provisioning a managed instance's owner", () => {
  it("makes a new owner once, named after the email's local part without a name", async () => {
    const state = memory();
    const body = { instanceId: "inst_a", owner: { ...owner, email: " Owner@Example.com ", name: " " } };
    await expect(provisionInstanceUseCase(body, instance, state.provisioning)).resolves.toEqual({
      provisioned: true,
      instanceId: "inst_a",
      ownerUserId: "usr_new1",
    });
    expect(state.users.get("usr_new1")).toEqual({ email: "owner@example.com", name: "owner" });
    expect(state.members.get("usr_new1")).toBe("owner");
    expect(state.audits).toMatchObject([
      {
        workspaceId: "ws_demo",
        actorUserId: null,
        actorType: "system",
        source: "api",
        action: "instance.provisioned",
        targetType: "user",
        targetId: "usr_new1",
        metadata: { instanceId: "inst_a" },
      },
    ]);
    // A repeat answers the same and records nothing; another owner is refused.
    await expect(provisionInstanceUseCase(body, instance, state.provisioning)).resolves.toMatchObject({
      ownerUserId: "usr_new1",
    });
    expect(state.audits).toHaveLength(1);
    const intruder = { instanceId: "inst_a", owner: { ...owner, subject: "intruder", email: "i@example.com" } };
    await expect(provisionInstanceUseCase(intruder, instance, state.provisioning)).rejects.toMatchObject({
      code: "already_provisioned",
      status: 409,
    });
    expect(state.calls).toEqual(["add ws_demo usr_new1"]);
  });

  it("refuses another instance, issuer or a record of another owner, before writing anyone", async () => {
    const state = memory();
    for (const [body, code] of [
      [null, "instance_mismatch"],
      [{ instanceId: "inst_b", owner }, "instance_mismatch"],
      [{ instanceId: "inst_a", owner: { ...owner, issuer: "https://other.example.com/" } }, "issuer_mismatch"],
      [{ instanceId: "inst_a", owner: { ...owner, subject: " " } }, "subject_required"],
      [{ instanceId: "inst_a", owner: { ...owner, email: 5 } }, "email_required"],
      [{ instanceId: "inst_a", owner: { ...owner, name: 5 } }, "invalid_name"],
    ] as const) {
      await expect(provisionInstanceUseCase(body, instance, state.provisioning), code).rejects.toMatchObject({
        code,
      });
    }
    state.setRecord({ instanceId: "inst_old", ownerIssuer: issuer, ownerSubject: "owner-sub", ownerUserId: "usr_x" });
    await expect(
      provisionInstanceUseCase({ instanceId: "inst_a", owner }, instance, state.provisioning),
    ).rejects.toMatchObject({ code: "already_provisioned" });
    expect(state.users.size).toBe(0);
    expect(state.members.size).toBe(0);
  });

  it("never merges into a user found by email, and makes a bound member the owner without a new entry", async () => {
    const state = memory();
    state.users.set("usr_access", { email: "owner@example.com", name: "Access" });
    await expect(
      provisionInstanceUseCase({ instanceId: "inst_a", owner }, instance, state.provisioning),
    ).rejects.toMatchObject({ code: "identity_email_in_use", status: 409 });

    state.identities.set(`${issuer} owner-sub`, "usr_access");
    state.members.set("usr_access", "admin");
    await expect(
      provisionInstanceUseCase({ instanceId: "inst_a", owner }, instance, state.provisioning),
    ).resolves.toMatchObject({ ownerUserId: "usr_access" });
    expect(state.members.get("usr_access")).toBe("owner");
    expect(state.users.get("usr_access")?.name).toBe("Access");
    expect(state.calls).toEqual(["promote ws_demo usr_access"]);
    expect(state.audits).toEqual([]);
  });
});

describe("linking an identity to an existing user", () => {
  it("links once, keeps an identity with its user and a user to one identity per issuer", async () => {
    const state = memory();
    await expect(linkIdentityUseCase(owner, instance, state.linking)).rejects.toMatchObject({
      code: "user_not_found",
      status: 404,
    });
    state.users.set("usr_owner", { email: "owner@example.com", name: "Owner" });
    state.users.set("usr_member", { email: "member@example.com", name: "Member" });
    state.identities.set(`${issuer} owner-sub`, "usr_owner");
    const member = { issuer, subject: "member-sub", email: "Member@example.com" };
    await expect(linkIdentityUseCase(member, instance, state.linking)).resolves.toEqual({
      linked: true,
      userId: "usr_member",
    });
    await expect(linkIdentityUseCase(member, instance, state.linking)).resolves.toEqual({
      linked: true,
      userId: "usr_member",
    });
    expect(state.audits).toMatchObject([
      { action: "identity.linked", targetId: "usr_member", actorType: "system", metadata: { issuer } },
    ]);
    await expect(
      linkIdentityUseCase({ ...member, subject: "owner-sub" }, instance, state.linking),
    ).rejects.toMatchObject({ code: "identity_in_use", status: 409 });
    await expect(
      linkIdentityUseCase({ ...member, subject: "member-sub-2" }, instance, state.linking),
    ).rejects.toMatchObject({ code: "user_has_identity", status: 409 });
    await expect(
      linkIdentityUseCase({ ...member, issuer: "https://other.example.com/" }, instance, state.linking),
    ).rejects.toMatchObject({ code: "issuer_mismatch", status: 400 });
  });

  it("refuses an identity linked to someone else meanwhile", async () => {
    const state = memory();
    state.users.set("usr_member", { email: "member@example.com", name: "Member" });
    state.users.set("usr_other", { email: "other@example.com", name: "Other" });
    const ports: IdentityLinkPorts = {
      ...state.linking,
      users: { ...state.linking.users, link: async () => void state.identities.set(`${issuer} s`, "usr_other") },
    };
    await expect(
      linkIdentityUseCase({ issuer, subject: "s", email: "member@example.com" }, instance, ports),
    ).rejects.toMatchObject({ code: "identity_in_use" });
    expect(state.audits).toEqual([]);
  });
});
