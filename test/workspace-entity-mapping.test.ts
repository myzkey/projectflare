import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createD1InboxRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/inbox-repository";
import { invitationFromRow } from "../packages/cloudflare/src/infrastructure/database/repositories/invitation-mapper";
import { createD1MemberRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/member-repository";
import { createD1ProjectRepository } from "../packages/cloudflare/src/infrastructure/database/repositories/project-repository";
import {
  memberProjectFromRow,
  workspaceFromRow,
} from "../packages/cloudflare/src/infrastructure/database/repositories/workspace-mapper";
import {
  presentInvitation,
  presentInvitationPreview,
  presentInvitationResult,
  presentMemberProfile,
  presentUserWorkspaces,
  presentWorkspace,
  presentWorkspaceMembers,
} from "../packages/cloudflare/src/presentation/workspace-presenter";
import type { Workspace } from "../packages/core/src/domain/project";
import type { Email } from "../packages/core/src/domain/values";
import type { Invitation } from "../packages/core/src/ports/members";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";

const keys = (value: unknown) => Object.keys(value as object).sort();
const now = "2026-06-01T09:30:00.000Z";
const stored = "2026-06-01 09:30:00";

const invitation = (overrides: Partial<Invitation> = {}): Invitation => ({
  id: "inv1",
  workspaceId: "w1",
  email: "new@example.com" as Email,
  role: "admin",
  projectId: "p1",
  projectRole: "viewer",
  invitedByUserId: "u1",
  expiresAt: "2026-06-15T09:30:00.000Z",
  acceptedAt: null,
  revokedAt: null,
  createdAt: now,
  ...overrides,
});

describe.each(testDialects)("the organization aggregate's mappers on %s", (dialect) => {
  let db: TestDatabase;

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    await db.exec(`
      INSERT INTO users (id, email, name) VALUES ('u1', 'u1@example.com', 'Uma'), ('u2', 'u2@example.com', NULL);
      INSERT INTO workspaces (id, name) VALUES ('w1', 'W1');
      INSERT INTO workspace_members (workspace_id, user_id, role, created_at) VALUES
        ('w1', 'u1', 'owner', '2026-05-01 08:00:00'), ('w1', 'u2', 'member', '2026-05-02 08:00:00');
      INSERT INTO projects (id, workspace_id, name, slug, key) VALUES ('p1', 'w1', 'P', 'p', 'PF');
      INSERT INTO project_members (project_id, user_id, role) VALUES ('p1', 'u2', 'editor');
    `);
  });

  it("writes an organization's fields to its columns and reads the same organization back", async () => {
    const workspace: Workspace = { id: "w2", name: "Second", createdAt: now, updatedAt: now };
    await createD1ProjectRepository(db.env).createWorkspace(workspace, "u2");
    expect(await db.get("SELECT * FROM workspaces WHERE id = 'w2'")).toEqual({
      id: "w2",
      name: "Second",
      created_at: stored,
      updated_at: stored,
      onboarded_at: null,
      checklist_dismissed_at: null,
    });
    expect(await db.get("SELECT role, created_at FROM workspace_members WHERE workspace_id = 'w2'")).toEqual({
      role: "owner",
      created_at: stored,
    });
    const members = createD1MemberRepository(db.env);
    expect(await members.findWorkspace("w2")).toEqual({
      ...workspace,
      createdAt: stored,
      updatedAt: stored,
      onboardedAt: null,
      checklistDismissedAt: null,
    });
    expect(await members.findWorkspace("missing")).toBeNull();
    const mine = await createD1ProjectRepository(db.env).listUserWorkspaces("u2");
    expect(mine.map((each) => [each.id, each.myRole]).sort()).toEqual([
      ["w1", "member"],
      ["w2", "owner"],
    ]);
  });

  it("reads members, their roles and projects with the domain's names", async () => {
    const members = createD1MemberRepository(db.env);
    expect(await members.listWorkspaceMembers("w1")).toEqual([
      { userId: "u1", email: "u1@example.com", name: "Uma", role: "owner", createdAt: "2026-05-01 08:00:00" },
      { userId: "u2", email: "u2@example.com", name: null, role: "member", createdAt: "2026-05-02 08:00:00" },
    ]);
    expect(await members.findWorkspaceMember("w1", "u2")).toMatchObject({ userId: "u2", role: "member" });
    expect(await members.findWorkspaceMember("w1", "nobody")).toBeNull();
    expect(await members.listUserWorkspaceRoles("u2")).toEqual([{ workspaceId: "w1", role: "member" }]);
    expect(await members.listUserProjectRoles("u2")).toEqual([{ projectId: "p1", role: "editor" }]);
    expect(await members.listMemberProjects("w1", "u2")).toEqual([
      { projectId: "p1", name: "P", slug: "p", role: "editor", openTaskCount: 0 },
    ]);
    expect(await members.findUserByEmail("u2@example.com")).toEqual({ id: "u2", email: "u2@example.com", name: null });
    // The inbox's audience: who can see the project (the owner as organization admin, u2 as editor).
    expect(await createD1InboxRepository(db.env).listAudience("p1")).toEqual(
      expect.arrayContaining([
        { userId: "u1", name: "Uma", email: "u1@example.com" },
        { userId: "u2", name: null, email: "u2@example.com" },
      ]),
    );
  });

  it("writes an invitation's fields to its columns and reads the same invitation back, with the names joined", async () => {
    const members = createD1MemberRepository(db.env);
    await members.createInvitation(invitation(), "hash1");
    expect(await db.get("SELECT * FROM workspace_invitations WHERE id = 'inv1'")).toEqual({
      id: "inv1",
      workspace_id: "w1",
      email: "new@example.com",
      role: "admin",
      project_id: "p1",
      project_role: "viewer",
      token_hash: "hash1",
      invited_by_user_id: "u1",
      expires_at: "2026-06-15T09:30:00.000Z",
      accepted_at: null,
      revoked_at: null,
      created_at: now,
    });
    const read = { ...invitation(), workspaceName: "W1", projectName: "P", invitedByName: "Uma" };
    expect(await members.findInvitation("inv1")).toEqual(read);
    expect(await members.findInvitationByTokenHash("hash1")).toEqual(read);
    expect(await members.listOpenInvitations("w1", now)).toEqual([read]);
    expect(await members.listOpenInvitationsForEmail("new@example.com", now)).toEqual([read]);
    await members.markInvitationAccepted("inv1", now);
    expect(await members.findInvitation("inv1")).toMatchObject({ acceptedAt: now, revokedAt: null });
    expect(await members.listOpenInvitations("w1", now)).toEqual([]);
  });
});

describe("the organization's mappers and presenter", () => {
  it("reads an organization and gives back the JSON clients have always read", () => {
    const row = {
      id: "w1",
      name: "W1",
      created_at: stored,
      updated_at: stored,
      onboarded_at: null,
      checklist_dismissed_at: stored,
    };
    expect(presentWorkspace(workspaceFromRow(row))).toEqual(row);
    expect(presentUserWorkspaces([{ ...workspaceFromRow(row), myRole: "admin" }])).toEqual([
      { ...row, my_role: "admin" },
    ]);
    // Made and not yet read back: no onboarding fields.
    expect(keys(presentWorkspace({ id: "w2", name: "N", createdAt: now, updatedAt: now }))).toEqual(
      ["id", "name", "created_at", "updated_at"].sort(),
    );
  });

  it("reads counts given as text as numbers", () => {
    expect(memberProjectFromRow({ project_id: "p1", name: "P", slug: "p", role: null, open_task_count: "3" })).toEqual({
      projectId: "p1",
      name: "P",
      slug: "p",
      role: null,
      openTaskCount: 3,
    });
  });

  it("shows members and a member's profile with snake_case keys", () => {
    const member = { userId: "u1", email: "u1@example.com", name: null, role: "member" as const, createdAt: stored };
    const json = { user_id: "u1", email: "u1@example.com", name: null, role: "member", created_at: stored };
    expect(presentWorkspaceMembers([member])).toEqual([json]);
    expect(
      presentMemberProfile({
        member,
        projects: [{ projectId: "p1", name: "P", slug: "p", role: "editor", viaWorkspace: false, openTaskCount: 2 }],
      }),
    ).toEqual({
      member: json,
      projects: [{ project_id: "p1", name: "P", slug: "p", role: "editor", via_workspace: false, open_task_count: 2 }],
    });
  });

  it("shows an invitation with the row's keys, and leaves out the names it was not read with", () => {
    const row = {
      id: "inv1",
      workspace_id: "w1",
      workspace_name: "W1",
      email: "new@example.com",
      role: "admin",
      project_id: null,
      project_name: null,
      project_role: null,
      invited_by_user_id: null,
      invited_by_name: null,
      expires_at: now,
      accepted_at: null,
      revoked_at: null,
      created_at: now,
    };
    expect(presentInvitation(invitationFromRow(row))).toEqual(row);
    const made = presentInvitation(invitation());
    expect(keys(made)).toEqual(
      keys(row).filter((key) => !["workspace_name", "project_name", "invited_by_name"].includes(key)),
    );
    expect(
      presentInvitationResult({ status: "invited", invitation: invitation(), inviteUrl: "u", emailSent: false }),
    ).toEqual({ status: "invited", invitation: made, inviteUrl: "u", emailSent: false });
    expect(presentInvitationResult({ status: "added", invitation: null, inviteUrl: null, emailSent: false })).toEqual({
      status: "added",
      invitation: null,
      inviteUrl: null,
      emailSent: false,
    });
    expect(presentInvitationPreview({ ...invitationFromRow(row), joined: false })).toEqual({
      workspace_name: "W1",
      project_name: null,
      email: "new@example.com",
      role: "admin",
      project_role: null,
      invited_by_name: null,
      expires_at: now,
      project_id: null,
      joined: false,
    });
  });
});

describe.each(testDialects)("the organization's answers on %s", (dialect) => {
  let env: Env;
  let db: TestDatabase;
  const owner = "owner@example.com";
  const bob = "bob@example.com";

  async function api(email: string, method: string, path: string, body?: unknown) {
    const response = await worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: {
          "CF-Access-Authenticated-User-Email": email,
          ...(body ? { "content-type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      }),
      env,
    );
    return { status: response.status, body: (await response.json().catch(() => null)) as any };
  }

  beforeEach(async () => {
    db = await createTestDatabase(dialect);
    env = db.env;
    if ((await api(owner, "GET", "/api/me")).status !== 200) throw new Error("sign-in failed");
  });

  it("sends REST's camelCase keys for organizations, as before", async () => {
    const workspace = ["id", "name", "createdAt", "updatedAt", "onboardedAt", "checklistDismissedAt"].sort();
    const listed = await api(owner, "GET", "/api/workspaces");
    expect(listed.body).toEqual([expect.objectContaining({ id: "ws_demo", myRole: "owner" })]);
    expect(keys(listed.body[0])).toEqual([...workspace, "myRole"].sort());
    const read = await api(owner, "GET", "/api/workspaces/ws_demo");
    expect(keys(read.body)).toEqual(workspace);
    const renamed = await api(owner, "PATCH", "/api/workspaces/ws_demo", { name: "Acme" });
    expect(renamed.body).toMatchObject({ id: "ws_demo", name: "Acme" });
    expect(keys(renamed.body)).toEqual(workspace);
    const created = await api(owner, "POST", "/api/workspaces", { name: "Second" });
    expect(created.status).toBe(201);
    expect(keys(created.body)).toEqual(["id", "name", "createdAt", "updatedAt"].sort());
    const me = await api(owner, "GET", "/api/me");
    expect(me.body.workspaces).toEqual(
      expect.arrayContaining([
        { id: "ws_demo", name: "Acme", role: "owner" },
        { id: created.body.id, name: created.body.name, role: "owner" },
      ]),
    );
  });

  it("sends REST's camelCase keys for members and invitations, as before", async () => {
    const project = await api(owner, "POST", "/api/workspaces/ws_demo/projects", { name: "Mobile" });
    const invited = await api(owner, "POST", "/api/workspaces/ws_demo/invitations", {
      email: bob,
      role: "member",
      projectId: project.body.id,
      projectRole: "viewer",
    });
    expect(invited.status).toBe(201);
    expect(keys(invited.body)).toEqual(["status", "invitation", "inviteUrl", "emailSent"].sort());
    const invitation = [
      "id",
      "workspaceId",
      "workspaceName",
      "email",
      "role",
      "projectId",
      "projectName",
      "projectRole",
      "invitedByUserId",
      "invitedByName",
      "expiresAt",
      "acceptedAt",
      "revokedAt",
      "createdAt",
    ].sort();
    expect(keys(invited.body.invitation)).toEqual(invitation);
    expect(invited.body.invitation).toMatchObject({
      workspaceId: "ws_demo",
      email: bob,
      projectId: project.body.id,
      projectName: "Mobile",
      projectRole: "viewer",
      acceptedAt: null,
      revokedAt: null,
    });
    const open = await api(owner, "GET", "/api/workspaces/ws_demo/invitations");
    expect(open.body).toHaveLength(1);
    expect(keys(open.body[0])).toEqual(invitation);
    const resent = await api(owner, "POST", `/api/invitations/${invited.body.invitation.id}/resend`);
    expect(keys(resent.body)).toEqual(["status", "invitation", "inviteUrl", "emailSent"].sort());
    expect(keys(resent.body.invitation)).toEqual(invitation);

    const token = decodeURIComponent(String(resent.body.inviteUrl).split("/invite/")[1]);
    const preview = await api(bob, "GET", `/api/invite/${encodeURIComponent(token)}`);
    expect(keys(preview.body)).toEqual(
      [
        "workspaceName",
        "projectName",
        "email",
        "role",
        "projectRole",
        "invitedByName",
        "expiresAt",
        "projectId",
        "joined",
      ].sort(),
    );
    expect(preview.body).toMatchObject({ joined: true, projectId: project.body.id });
    const accepted = await api(bob, "POST", `/api/invite/${encodeURIComponent(token)}/accept`, {});
    expect(accepted.body).toEqual({ workspaceId: "ws_demo", projectId: project.body.id });

    const member = ["userId", "email", "name", "role", "createdAt"].sort();
    const members = await api(owner, "GET", "/api/workspaces/ws_demo/members");
    expect(members.body.map((person: { email: string; role: string }) => [person.email, person.role])).toEqual([
      [owner, "owner"],
      [bob, "member"],
    ]);
    for (const person of members.body) expect(keys(person)).toEqual(member);
    const bobId = members.body[1].userId;
    const profile = await api(owner, "GET", `/api/workspaces/ws_demo/members/${bobId}`);
    expect(keys(profile.body)).toEqual(["member", "projects"]);
    expect(keys(profile.body.member)).toEqual(member);
    expect(profile.body.projects).toEqual([
      {
        projectId: project.body.id,
        name: "Mobile",
        slug: project.body.slug,
        role: "viewer",
        openTaskCount: 0,
        viaWorkspace: false,
      },
    ]);
    const changed = await api(owner, "PATCH", `/api/workspaces/ws_demo/members/${bobId}`, { role: "admin" });
    expect(changed.body).toMatchObject({ userId: bobId, role: "admin" });
    expect(keys(changed.body)).toEqual(member);
  });
});
