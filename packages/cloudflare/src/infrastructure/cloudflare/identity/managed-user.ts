/**
 * Managed mode (docs/adr/0001-managed-mode-authentication.md): who signs in, from a verified OIDC ID token, bound to a
 * user by issuer and subject; and the control plane's one-time provisioning of the owner. Authorization afterwards is
 * the same as for every other user (createRequestAccess, the route table).
 */
import { admitSignedInUserUseCase } from "@projectflare/core/application/usecases/manage-members";
import { parsePersonName } from "@projectflare/core/domain/access";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { parseEmail } from "@projectflare/core/domain/values";
import { createD1AuditLog } from "../../database/repositories/audit-log-repository";
import { createMemberUseCasePorts } from "../../database/repositories/member-repository";
import { instanceSettings } from "../../database/repositories/instance-settings-repository";
import { database, hasDatabase, sqlNow } from "../../database/database";
import { type Env, managedAuthConfig, type ManagedAuthConfig } from "../env";
import { type OidcIdentity, verifyOidcJwt } from "./oidc-jwt";
import { keepInvitationsAtLimit } from "./invitation-limit";

/** The organization a fresh installation's owner owns (created by the first migration). */
const instanceWorkspaceId = "ws_demo";

type SignedIn = { id: string; email: string; name: string; group: null };

/** Managed mode's settings, or a refusal: a half-configured instance lets nobody in. */
export function requireManagedConfig(env: Env): ManagedAuthConfig {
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
    .select(["u.id", "u.email", "u.name"])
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

/**
 * The user of an identity, created on its first sign-in (with a random id). Never merged into a user found by email:
 * an email another user has is refused (identity_email_in_use).
 */
async function bindIdentity(
  env: Env,
  identity: OidcIdentity,
  readOnly: boolean,
): Promise<{ id: string; email: string; name: string }> {
  const fallbackName = identity.name ?? identity.email.split("@")[0] ?? identity.email;
  const found = await userOfIdentity(env, identity.issuer, identity.subject);
  if (found) {
    // The provider's email follows a change there, unless another user has it already (not while read-only).
    if (!readOnly && found.email !== identity.email && !(await userOfEmail(env, identity.email))) {
      await database(env)
        .db.updateTable("users")
        .set({ email: identity.email, updated_at: sqlNow() })
        .where("id", "=", found.id)
        .execute()
        .catch(() => undefined);
      return { id: found.id, email: identity.email, name: found.name || fallbackName };
    }
    return { id: found.id, email: found.email, name: found.name || fallbackName };
  }
  if (await userOfEmail(env, identity.email)) throw new ApplicationError("identity_email_in_use", 403);
  // Read-only: a new user cannot be written; they sign in once the instance is active again.
  if (readOnly) throw new ApplicationError("instance_read_only", 503);

  const id = `usr_${crypto.randomUUID().replaceAll("-", "")}`;
  const { db, batch } = database(env);
  await batch([
    db.insertInto("users").values({ id, email: identity.email, name: fallbackName, access_group: null }),
    db
      .insertInto("user_identities")
      .values({ issuer: identity.issuer, subject: identity.subject, user_id: id })
      .onConflict((oc) => oc.columns(["issuer", "subject"]).doNothing()),
  ]).catch(() => undefined);
  // Two first sign-ins at once: the identity is bound to one user, whichever was written.
  const bound = await userOfIdentity(env, identity.issuer, identity.subject);
  if (!bound) throw new ApplicationError("identity_email_in_use", 403);
  return { id: bound.id, email: bound.email, name: bound.name || fallbackName };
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
  // Read-only (docs/limits.md): signing in writes nothing; invitations are accepted after.
  const readOnly = (await instanceSettings(env)).state === "read_only";
  const user = await bindIdentity(env, identity, readOnly);
  if (readOnly) return { ...user, group: null };
  // Open invitations for the (verified) email are accepted; nobody becomes owner by signing in.
  const joined = await admitSignedInUserUseCase(user, null, createMemberUseCasePorts(env)).catch(
    keepInvitationsAtLimit,
  );
  for (const { workspaceId, invitationId, role } of joined) {
    await createD1AuditLog(env).record({
      workspaceId,
      actorUserId: user.id,
      actorType: "user",
      source: "ui",
      operationId: crypto.randomUUID(),
      action: "invitation.accept",
      targetType: "invitation",
      targetId: invitationId,
      outcome: "success",
      metadata: { role },
    });
  }
  return { ...user, group: null };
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

type OwnerInput = { issuer?: unknown; subject?: unknown; email?: unknown; name?: unknown };

function ownerOf(value: unknown, config: ManagedAuthConfig) {
  const owner = (value && typeof value === "object" ? value : {}) as OwnerInput;
  const text = (field: unknown) => (typeof field === "string" ? field.trim() : "");
  const issuer = text(owner.issuer);
  const subject = text(owner.subject);
  if (issuer !== config.issuer) throw new ApplicationError("issuer_mismatch", 400);
  if (!subject || subject.length > 255) throw new ApplicationError("subject_required", 400);
  const email = parseEmail(owner.email, {
    field: "email",
    codes: { type: "email_required", invalid: "email_required" },
  });
  // The same rule as a profile's name (80 characters); left out or blank, the email's local part.
  const blank =
    owner.name === undefined || owner.name === null || (typeof owner.name === "string" && !owner.name.trim());
  const name = blank ? null : parsePersonName(owner.name);
  return { issuer, subject, email, name };
}

async function audit(env: Env, action: string, userId: string, metadata: Record<string, unknown>) {
  await createD1AuditLog(env).record({
    workspaceId: instanceWorkspaceId,
    actorUserId: null,
    actorType: "system",
    source: "api",
    operationId: crypto.randomUUID(),
    action,
    targetType: "user",
    targetId: userId,
    outcome: "success",
    metadata,
  });
}

/**
 * POST /api/system/provision: makes the given identity the owner of this instance, once. The record is a single row
 * inserted only if absent, so concurrent and repeated calls agree on one owner: a repeat for the same owner answers
 * again, one for another owner is refused (409 already_provisioned).
 */
export async function provisionInstance(request: Request, env: Env) {
  await requireProvisioningSecret(request, env);
  const config = requireManagedConfig(env);
  const body = (await request.json().catch(() => null)) as { instanceId?: unknown; owner?: unknown } | null;
  if (body?.instanceId !== config.instanceId) throw new ApplicationError("instance_mismatch", 409);
  const owner = ownerOf(body.owner, config);
  const { db } = database(env);

  const known = await userOfIdentity(env, owner.issuer, owner.subject);
  if (!known && (await userOfEmail(env, owner.email))) throw new ApplicationError("identity_email_in_use", 409);
  await db
    .insertInto("system_provisioning")
    .values({
      id: "initial",
      instance_id: config.instanceId,
      owner_issuer: owner.issuer,
      owner_subject: owner.subject,
      owner_user_id: known?.id ?? `usr_${crypto.randomUUID().replaceAll("-", "")}`,
    })
    .onConflict((oc) => oc.column("id").doNothing())
    .execute();
  const row = await provisioning(env);
  if (!row || row.instance_id !== config.instanceId || row.owner_issuer !== owner.issuer) {
    throw new ApplicationError("already_provisioned", 409);
  }
  if (row.owner_subject !== owner.subject) throw new ApplicationError("already_provisioned", 409);

  // Whichever call wrote the row, its user id is the owner's; the rest is idempotent.
  const userId = row.owner_user_id;
  await db
    .insertInto("users")
    .values({ id: userId, email: owner.email, name: owner.name ?? owner.email.split("@")[0] ?? owner.email })
    .onConflict((oc) => oc.column("id").doNothing())
    .execute();
  await db
    .insertInto("user_identities")
    .values({ issuer: owner.issuer, subject: owner.subject, user_id: userId })
    .onConflict((oc) => oc.columns(["issuer", "subject"]).doNothing())
    .execute();
  const member = await db
    .selectFrom("workspace_members")
    .select("role")
    .where("workspace_id", "=", instanceWorkspaceId)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  if (!member) {
    await db
      .insertInto("workspace_members")
      .values({ workspace_id: instanceWorkspaceId, user_id: userId, role: "owner" })
      .onConflict((oc) => oc.columns(["workspace_id", "user_id"]).doUpdateSet({ role: "owner" }))
      .execute();
    await audit(env, "instance.provisioned", userId, { instanceId: config.instanceId });
  } else if (member.role !== "owner") {
    await db
      .updateTable("workspace_members")
      .set({ role: "owner" })
      .where("workspace_id", "=", instanceWorkspaceId)
      .where("user_id", "=", userId)
      .execute();
  }
  return { provisioned: true, instanceId: config.instanceId, ownerUserId: userId };
}

/**
 * POST /api/system/identities: links an identity to the existing user with an email (a person moved from Access
 * sign-in), once. An identity already bound stays with its user; a user keeps one identity per issuer.
 */
export async function linkIdentity(request: Request, env: Env) {
  await requireProvisioningSecret(request, env);
  const config = requireManagedConfig(env);
  const owner = ownerOf(await request.json().catch(() => null), config);
  const user = await userOfEmail(env, owner.email);
  if (!user) throw new ApplicationError("user_not_found", 404);
  const bound = await userOfIdentity(env, owner.issuer, owner.subject);
  if (bound) {
    if (bound.id !== user.id) throw new ApplicationError("identity_in_use", 409);
    return { linked: true, userId: user.id };
  }
  const other = await database(env)
    .db.selectFrom("user_identities")
    .select("subject")
    .where("user_id", "=", user.id)
    .where("issuer", "=", owner.issuer)
    .executeTakeFirst();
  if (other) throw new ApplicationError("user_has_identity", 409);
  await database(env)
    .db.insertInto("user_identities")
    .values({ issuer: owner.issuer, subject: owner.subject, user_id: user.id })
    .onConflict((oc) => oc.columns(["issuer", "subject"]).doNothing())
    .execute();
  const linked = await userOfIdentity(env, owner.issuer, owner.subject);
  if (linked?.id !== user.id) throw new ApplicationError("identity_in_use", 409);
  await audit(env, "identity.linked", user.id, { issuer: owner.issuer });
  return { linked: true, userId: user.id };
}
