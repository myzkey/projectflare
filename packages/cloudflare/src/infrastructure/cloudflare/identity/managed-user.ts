/**
 * Managed mode (docs/adr/0001-managed-mode-authentication.md): who signs in, from a verified OIDC ID token, bound to a
 * user by issuer and subject; and the control plane's one-time provisioning of the owner. Authorization afterwards is
 * the same as for every other user (createRequestAccess, the route table).
 */
import {
  linkIdentityUseCase,
  provisionInstanceUseCase,
} from "@projectflare/core/application/usecases/provision-instance";
import { signInWithIdentityUseCase } from "@projectflare/core/application/usecases/sign-in";
import type { WorkspaceRole } from "@projectflare/core/domain/access";
import { ApplicationError } from "@projectflare/core/domain/errors";
import type { IdentityLinkRepository, ProvisioningRepository } from "@projectflare/core/ports/provisioning";
import type { IdentityUserRepository } from "@projectflare/core/ports/sign-in";
import { createD1AuditLog } from "../../database/repositories/audit-log-repository";
import { createMemberUseCasePorts } from "../../database/repositories/member-repository";
import { createInstanceSettingsRepository } from "../../database/repositories/instance-settings-repository";
import { database, hasDatabase, sqlNow } from "../../database/database";
import { type Env, managedAuthConfig, type ManagedAuthConfig } from "../env";
import { verifyOidcJwt } from "./oidc-jwt";
import { warnInvitationsWaiting } from "./invitation-limit";
import { newUserId } from "../ids";

/** The organization a fresh installation's owner owns (created by the first migration). */
const instanceWorkspaceId = "ws_demo";

type SignedIn = { id: string; email: string; name: string; group: null };

/** Managed mode's settings, or a refusal: a half-configured instance lets nobody in. */
function requireManagedConfig(env: Env): ManagedAuthConfig {
  const config = managedAuthConfig(env);
  if (!config || !hasDatabase(env)) throw new ApplicationError("auth_not_configured", 503);
  return config;
}

async function provisioning(env: Env) {
  return database(env).db.selectFrom("system_provisioning").selectAll().where("id", "=", "initial").executeTakeFirst();
}

/** Refuses every request (REST and MCP) until the settings are complete and the owner is provisioned. */
export async function requireManagedReady(env: Env): Promise<ManagedAuthConfig> {
  const config = requireManagedConfig(env);
  const row = await provisioning(env);
  if (!row || row.instance_id !== config.instanceId) throw new ApplicationError("instance_not_provisioned", 503);
  return config;
}

/** What /api/health says of managed mode: whether it is set up and provisioned (no ids, no names). */
export async function managedStatus(env: Env) {
  const config = managedAuthConfig(env);
  if (!config || !hasDatabase(env)) return { configured: false, provisioned: false };
  const row = await provisioning(env).catch(() => null);
  return { configured: true, provisioned: Boolean(row && row.instance_id === config.instanceId) };
}

function idToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) return header.slice(7).trim() || null;
  const cookie = request.headers.get("cookie") ?? "";
  for (const part of cookie.split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === "pf_id_token") return value.join("=") || null;
  }
  return null;
}

async function userOfIdentity(env: Env, issuer: string, subject: string) {
  return database(env)
    .db.selectFrom("user_identities as i")
    .innerJoin("users as u", "u.id", "i.user_id")
    .select((eb) => [
      "u.id",
      "u.email",
      "u.name",
      // With the user, so a member's sign-in is this one query (sign-in.ts admit).
      eb
        .exists(eb.selectFrom("workspace_members as m").select("m.user_id").whereRef("m.user_id", "=", "u.id"))
        .as("belongs_to_organization"),
    ])
    .where("i.issuer", "=", issuer)
    .where("i.subject", "=", subject)
    .executeTakeFirst();
}

async function userOfEmail(env: Env, email: string) {
  return database(env)
    .db.selectFrom("users")
    .select(["id"])
    .where((eb) => eb(eb.fn("lower", ["email"]), "=", email.toLowerCase()))
    .executeTakeFirst();
}

/** Users bound to an identity provider's issuer and subject (sign-in.ts signInWithIdentityUseCase). */
function identityUsers(env: Env): IdentityUserRepository {
  return {
    findByIdentity: async ({ issuer, subject }) => {
      const found = await userOfIdentity(env, issuer, subject);
      if (!found) return null;
      const { belongs_to_organization, ...user } = found;
      return { ...user, belongsToOrganization: Boolean(belongs_to_organization) };
    },
    emailInUse: async (email) => Boolean(await userOfEmail(env, email)),
    updateEmail: async (userId, email) => {
      await database(env)
        .db.updateTable("users")
        .set({ email, updated_at: sqlNow() })
        .where("id", "=", userId)
        .execute()
        .catch(() => undefined);
    },
    createBound: async (user, { issuer, subject }) => {
      const { db, batch } = database(env);
      await batch([
        db.insertInto("users").values({ id: user.id, email: user.email, name: user.name, access_group: null }),
        db
          .insertInto("user_identities")
          .values({ issuer, subject, user_id: user.id })
          .onConflict((oc) => oc.columns(["issuer", "subject"]).doNothing()),
      ]).catch(() => undefined);
    },
  };
}

/** The signed-in user of a managed instance, or a refusal (503 while not ready, 401 without a valid token). */
export async function signInManaged(request: Request, env: Env): Promise<SignedIn> {
  const config = await requireManagedReady(env);
  const identity = await verifyOidcJwt(idToken(request), config);
  if (!identity) {
    // To the log only, never the token: anyone can cause this.
    console.warn(`sign-in refused: ${idToken(request) ? "refused token" : "no token"}`);
    throw new ApplicationError("unauthenticated", 401);
  }
  // What signing in may write (read-only: nothing; invitations are accepted after) is core's decision (sign-in.ts).
  const { user, invitationsWaiting } = await signInWithIdentityUseCase(identity, {
    settings: createInstanceSettingsRepository(env),
    users: identityUsers(env),
    userIds: { create: newUserId },
    members: createMemberUseCasePorts(env),
    audit: createD1AuditLog(env),
  });
  if (invitationsWaiting) warnInvitationsWaiting();
  return { id: user.id, email: user.email, name: user.name, group: null };
}

const digest = async (value: string) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));

/** Whether the request carries the control plane's secret (Authorization: Bearer), compared in constant time. */
export async function hasProvisioningSecret(request: Request, env: Env): Promise<boolean> {
  const expected = env.PROVISIONING_SECRET?.trim() ?? "";
  const header = request.headers.get("authorization") ?? "";
  const sent = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const [a, b] = await Promise.all([digest(sent), digest(expected)]);
  let difference = sent && expected ? 0 : 1;
  for (let index = 0; index < a.length; index += 1) difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return difference === 0;
}

/** The control plane's credential, or 401. */
async function requireProvisioningSecret(request: Request, env: Env) {
  requireManagedConfig(env);
  if (!(await hasProvisioningSecret(request, env))) throw new ApplicationError("unauthenticated", 401);
}

/** The instance's provisioning record and the owner it makes (provision-instance.ts provisionInstanceUseCase). */
function provisioningRecords(env: Env): ProvisioningRepository {
  const { db } = database(env);
  return {
    claim: async (record) => {
      await db
        .insertInto("system_provisioning")
        .values({
          id: "initial",
          instance_id: record.instanceId,
          owner_issuer: record.ownerIssuer,
          owner_subject: record.ownerSubject,
          owner_user_id: record.ownerUserId,
        })
        .onConflict((oc) => oc.column("id").doNothing())
        .execute();
      const row = await provisioning(env);
      return row
        ? {
            instanceId: row.instance_id,
            ownerIssuer: row.owner_issuer,
            ownerSubject: row.owner_subject,
            ownerUserId: row.owner_user_id,
          }
        : null;
    },
    ensureUser: async (user, { issuer, subject }) => {
      await db
        .insertInto("users")
        .values({ id: user.id, email: user.email, name: user.name })
        .onConflict((oc) => oc.column("id").doNothing())
        .execute();
      await db
        .insertInto("user_identities")
        .values({ issuer, subject, user_id: user.id })
        .onConflict((oc) => oc.columns(["issuer", "subject"]).doNothing())
        .execute();
    },
    roleOf: async (workspaceId, userId) => {
      const member = await db
        .selectFrom("workspace_members")
        .select("role")
        .where("workspace_id", "=", workspaceId)
        .where("user_id", "=", userId)
        .executeTakeFirst();
      return member ? (member.role as WorkspaceRole) : null;
    },
    addOwner: async (workspaceId, userId) => {
      await db
        .insertInto("workspace_members")
        .values({ workspace_id: workspaceId, user_id: userId, role: "owner" })
        .onConflict((oc) => oc.columns(["workspace_id", "user_id"]).doUpdateSet({ role: "owner" }))
        .execute();
    },
    makeOwner: async (workspaceId, userId) => {
      await db
        .updateTable("workspace_members")
        .set({ role: "owner" })
        .where("workspace_id", "=", workspaceId)
        .where("user_id", "=", userId)
        .execute();
    },
  };
}

/** Users and their identities, for linking (provision-instance.ts linkIdentityUseCase). */
function identityLinks(env: Env): IdentityLinkRepository {
  const { db } = database(env);
  return {
    findByIdentity: identityUsers(env).findByIdentity,
    userIdOfEmail: async (email) => (await userOfEmail(env, email))?.id ?? null,
    hasIdentityOf: async (userId, issuer) =>
      Boolean(
        await db
          .selectFrom("user_identities")
          .select("subject")
          .where("user_id", "=", userId)
          .where("issuer", "=", issuer)
          .executeTakeFirst(),
      ),
    link: async ({ issuer, subject }, userId) => {
      await db
        .insertInto("user_identities")
        .values({ issuer, subject, user_id: userId })
        .onConflict((oc) => oc.columns(["issuer", "subject"]).doNothing())
        .execute();
    },
  };
}

const managedInstance = (config: ManagedAuthConfig) => ({
  instanceId: config.instanceId,
  issuer: config.issuer,
  workspaceId: instanceWorkspaceId,
});

/** POST /api/system/provision: makes the given identity the owner of this instance, once (provisionInstanceUseCase). */
export async function provisionInstance(request: Request, env: Env) {
  await requireProvisioningSecret(request, env);
  const config = requireManagedConfig(env);
  const body = (await request.json().catch(() => null)) as { instanceId?: unknown; owner?: unknown } | null;
  return provisionInstanceUseCase(body, managedInstance(config), {
    users: identityUsers(env),
    provisioning: provisioningRecords(env),
    userIds: { create: newUserId },
    audit: createD1AuditLog(env),
  });
}

/** POST /api/system/identities: links an identity to the existing user with an email, once (linkIdentityUseCase). */
export async function linkIdentity(request: Request, env: Env) {
  await requireProvisioningSecret(request, env);
  const config = requireManagedConfig(env);
  const body = await request.json().catch(() => null);
  return linkIdentityUseCase(body, managedInstance(config), {
    users: identityLinks(env),
    audit: createD1AuditLog(env),
  });
}
