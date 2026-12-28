import { describe, expect, it, vi } from "vitest";
import {
  instanceWritableUseCase,
  requireBackupConsistentUseCase,
  runInstanceCommand,
} from "../packages/core/src/application/usecases/manage-instance";
import { signInByEmailUseCase, signInWithIdentityUseCase } from "../packages/core/src/application/usecases/sign-in";
import { ApplicationError } from "../packages/core/src/domain/errors";
import {
  assertWritable,
  defaultInstanceSettings,
  type InstanceOperation,
  type InstanceState,
  instanceAllows,
  isWritable,
} from "../packages/core/src/domain/instance";
import type { MemberUseCasePorts } from "../packages/core/src/ports/members";
import type {
  EmailSignInPorts,
  IdentitySignInPorts,
  IdentityUserRepository,
  StoredUser,
} from "../packages/core/src/ports/sign-in";

const settingsOf = (state: InstanceState) => ({ ...defaultInstanceSettings, state });
const statePorts = (state: InstanceState) => ({ settings: { read: async () => settingsOf(state) } });

async function refusal(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(ApplicationError);
  return error as ApplicationError;
}

describe("read-only policy", () => {
  it("takes everything while active", () => {
    for (const operation of ["read", "write", "instance.set_state", "project.export"] as InstanceOperation[]) {
      expect(instanceAllows(settingsOf("active"), operation)).toBe(true);
    }
    expect(isWritable(settingsOf("active"))).toBe(true);
    expect(() => assertWritable(settingsOf("active"))).not.toThrow();
  });

  it("takes reads, switching the state back and exports while read-only, and refuses other changes", () => {
    const readOnly = settingsOf("read_only");
    expect(instanceAllows(readOnly, "read")).toBe(true);
    expect(instanceAllows(readOnly, "instance.set_state")).toBe(true);
    expect(instanceAllows(readOnly, "project.export")).toBe(true);
    expect(instanceAllows(readOnly, "write")).toBe(false);
    expect(isWritable(readOnly)).toBe(false);
    expect(() => assertWritable(readOnly)).toThrow(
      expect.objectContaining({ code: "instance_read_only", status: 503 }),
    );
  });

  it("runs a command only when the instance takes its operation", async () => {
    const command = vi.fn(async () => "done");
    await expect(runInstanceCommand("write", statePorts("active"), command)).resolves.toBe("done");
    const refused = await refusal(runInstanceCommand("write", statePorts("read_only"), command));
    expect([refused.code, refused.status]).toEqual(["instance_read_only", 503]);
    expect(command).toHaveBeenCalledTimes(1);
    await expect(runInstanceCommand("instance.set_state", statePorts("read_only"), command)).resolves.toBe("done");
    await expect(runInstanceCommand("read", statePorts("read_only"), command)).resolves.toBe("done");
  });

  it("says whether anything may be written, and reads a backup only while read-only", async () => {
    await expect(instanceWritableUseCase(statePorts("active"))).resolves.toBe(true);
    await expect(instanceWritableUseCase(statePorts("read_only"))).resolves.toBe(false);
    await expect(requireBackupConsistentUseCase(statePorts("read_only"))).resolves.toBeUndefined();
    const refused = await refusal(requireBackupConsistentUseCase(statePorts("active")));
    expect([refused.code, refused.status]).toEqual(["instance_not_read_only", 409]);
  });
});

/** Member ports where nobody is a member and nobody is invited, unless a test says otherwise. */
function memberPorts(overrides: Partial<MemberUseCasePorts["members"]> = {}): MemberUseCasePorts {
  return {
    ids: { create: () => "id" },
    clock: { now: () => "2026-01-01T00:00:00.000Z" },
    tokens: { create: () => "token", hash: async (token: string) => token },
    mailer: { send: async () => false },
    limits: {
      settings: { read: async () => defaultInstanceSettings },
      usage: {
        countProjects: async () => 0,
        countMembers: async () => 0,
        storageBytes: async () => 0,
        countOwnedWorkspaces: async () => 0,
      },
    },
    members: {
      listOpenInvitationsForEmail: async () => [],
      listUserWorkspaceRoles: async () => [],
      countWorkspaceMembers: async () => 1,
      addFirstOwner: vi.fn(async () => undefined),
      addWorkspaceMember: vi.fn(async () => undefined),
      findWorkspaceRole: async () => null,
      ...overrides,
    } as unknown as MemberUseCasePorts["members"],
  };
}

describe("signing in by email", () => {
  const identity = { email: "a@example.com", name: "A", group: null };
  const admission = { kind: "access", workspaceId: "ws_demo", onlyEmail: null } as const;
  function ports(
    state: InstanceState,
    options: { known?: StoredUser | null; restoring?: boolean; member?: boolean } = {},
  ) {
    const recordSignIn = vi.fn(async (input: { id: string; email: string; name: string }) => ({
      id: input.id,
      email: input.email,
      name: input.name,
      belongsToOrganization: Boolean(options.member),
    }));
    const record = vi.fn(async () => undefined);
    const members = memberPorts();
    const value: EmailSignInPorts = {
      ...statePorts(state),
      restores: { inProgress: async () => Boolean(options.restoring) },
      users: { recordSignIn, findByEmail: async () => options.known ?? null },
      userIds: { create: () => "usr_new" },
      members,
      audit: { record },
    };
    return { value, recordSignIn, record, members };
  }

  it("signs nobody in while a restore runs", async () => {
    const { value, recordSignIn } = ports("active", { restoring: true });
    const refused = await refusal(signInByEmailUseCase(identity, admission, value));
    expect([refused.code, refused.status]).toEqual(["restore_in_progress", 503]);
    expect(recordSignIn).not.toHaveBeenCalled();
  });

  it("lets a known user in without writing while read-only, and refuses someone new", async () => {
    const known = ports("read_only", { known: { id: "usr_a", email: "a@example.com", name: null } });
    await expect(signInByEmailUseCase(identity, admission, known.value)).resolves.toEqual({
      user: { id: "usr_a", email: "a@example.com", name: "a" },
      invitationsWaiting: false,
    });
    expect(known.recordSignIn).not.toHaveBeenCalled();
    expect(known.record).not.toHaveBeenCalled();

    const stranger = ports("read_only");
    const refused = await refusal(signInByEmailUseCase(identity, admission, stranger.value));
    expect([refused.code, refused.status]).toEqual(["instance_read_only", 503]);
    expect(stranger.recordSignIn).not.toHaveBeenCalled();
  });

  it("records the sign-in while active, and the development user owns the demo organization", async () => {
    const { value, recordSignIn, members } = ports("active");
    const result = await signInByEmailUseCase(identity, { kind: "development", workspaceId: "ws_demo" }, value);
    expect(result.user.id).toBe("usr_new");
    expect(recordSignIn).toHaveBeenCalledWith({ id: "usr_new", email: "a@example.com", name: "A", group: null });
    expect(members.members.addWorkspaceMember).toHaveBeenCalledWith("ws_demo", "usr_new", "owner");
    expect(result.user).toEqual({ id: "usr_new", email: "a@example.com", name: "A" });
  });

  it("does nothing more for someone who belongs to an organization already (every request signs in)", async () => {
    const listOpenInvitationsForEmail = vi.fn(async () => []);
    const countWorkspaceMembers = vi.fn(async () => 1);
    const member = ports("active", { member: true });
    member.value.members = memberPorts({ listOpenInvitationsForEmail, countWorkspaceMembers });
    await expect(signInByEmailUseCase(identity, admission, member.value)).resolves.toEqual({
      user: { id: "usr_new", email: "a@example.com", name: "A" },
      invitationsWaiting: false,
    });
    await signInByEmailUseCase(identity, { kind: "development", workspaceId: "ws_demo" }, member.value);
    expect(listOpenInvitationsForEmail).not.toHaveBeenCalled();
    expect(countWorkspaceMembers).not.toHaveBeenCalled();
    expect(member.value.members.members.addWorkspaceMember).not.toHaveBeenCalled();
    expect(member.record).not.toHaveBeenCalled();

    // Someone who belongs nowhere (new, or removed) is admitted as before: their open invitations are looked up.
    const newcomer = ports("active");
    newcomer.value.members = memberPorts({ listOpenInvitationsForEmail, countWorkspaceMembers });
    await signInByEmailUseCase(identity, admission, newcomer.value);
    expect(listOpenInvitationsForEmail).toHaveBeenCalledTimes(1);
    expect(countWorkspaceMembers).toHaveBeenCalledTimes(1);
  });

  it("makes the first user owner and records it", async () => {
    const { value, record } = ports("active");
    value.members = memberPorts({
      countWorkspaceMembers: async () => 0,
      findWorkspaceRole: async () => "owner",
    });
    await signInByEmailUseCase(identity, admission, value);
    expect(value.members.members.addFirstOwner).toHaveBeenCalledWith("ws_demo", "usr_new");
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "workspace.first_owner", targetId: "usr_new", metadata: { role: "owner" } }),
    );
  });

  it("leaves invitations open past the member limit", async () => {
    const { value } = ports("active");
    value.members = memberPorts({
      listOpenInvitationsForEmail: async () => {
        throw new ApplicationError("limit_reached", 409);
      },
    });
    await expect(signInByEmailUseCase(identity, admission, value)).resolves.toMatchObject({
      invitationsWaiting: true,
    });
  });
});

describe("signing in with an identity provider", () => {
  const identity = { issuer: "https://idp", subject: "sub", email: "new@example.com", name: null };
  function ports(state: InstanceState, users: Partial<IdentityUserRepository>) {
    const value: IdentitySignInPorts = {
      ...statePorts(state),
      users: {
        findByIdentity: async () => null,
        emailInUse: async () => false,
        updateEmail: vi.fn(async () => undefined),
        createBound: vi.fn(async () => undefined),
        ...users,
      },
      userIds: { create: () => "usr_new" },
      members: memberPorts(),
      audit: { record: vi.fn(async () => undefined) },
    };
    return value;
  }

  it("keeps a known user's email while read-only and follows the provider's while active", async () => {
    const known = { id: "usr_a", email: "old@example.com", name: "A", belongsToOrganization: true };
    const readOnly = ports("read_only", { findByIdentity: async () => known });
    await expect(signInWithIdentityUseCase(identity, readOnly)).resolves.toMatchObject({
      user: { id: "usr_a", email: "old@example.com" },
    });
    expect(readOnly.users.updateEmail).not.toHaveBeenCalled();

    const active = ports("active", { findByIdentity: async () => known });
    await expect(signInWithIdentityUseCase(identity, active)).resolves.toMatchObject({
      user: { id: "usr_a", email: "new@example.com" },
    });
    expect(active.users.updateEmail).toHaveBeenCalledWith("usr_a", "new@example.com");
  });

  it("refuses an email another user has before the read-only state, and a new user while read-only", async () => {
    const taken = await refusal(
      signInWithIdentityUseCase(identity, ports("read_only", { emailInUse: async () => true })),
    );
    expect([taken.code, taken.status]).toEqual(["identity_email_in_use", 403]);

    const readOnly = ports("read_only", {});
    const refused = await refusal(signInWithIdentityUseCase(identity, readOnly));
    expect([refused.code, refused.status]).toEqual(["instance_read_only", 503]);
    expect(readOnly.users.createBound).not.toHaveBeenCalled();
  });

  it("creates the user bound to the identity while active", async () => {
    let bound: (StoredUser & { belongsToOrganization: boolean }) | null = null;
    const value = ports("active", {
      findByIdentity: async () => bound,
      createBound: vi.fn(async (user) => {
        bound = { ...user, belongsToOrganization: false };
      }),
    });
    await expect(signInWithIdentityUseCase(identity, value)).resolves.toEqual({
      user: { id: "usr_new", email: "new@example.com", name: "new" },
      invitationsWaiting: false,
    });
    expect(value.users.createBound).toHaveBeenCalledWith(
      { id: "usr_new", email: "new@example.com", name: "new" },
      { issuer: "https://idp", subject: "sub" },
    );
  });
});
