import { admitSignedInUserUseCase } from "@projectflare/core/application/usecases/manage-members";
import { createMemberUseCasePorts } from "../../database/repositories/member-repository";
import { createD1UserRepository } from "../../database/repositories/user-repository";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { createD1AuditLog } from "../../database/repositories/audit-log-repository";
import { database, hasDatabase } from "../../database/database";
import { accessHalfConfigured, accessMode, type Env, isDevelopmentMode, isManagedMode } from "../env";
import { findLearnedAccessConfig } from "../../database/repositories/access-settings-repository";
import { type AccessIdentity, accessJwtConfig, verifyAccessJwt } from "./access-jwt";
import { emailUserId, newUserId } from "../ids";
import { signInManaged } from "./managed-user";
import { keepInvitationsAtLimit } from "./invitation-limit";
import { instanceSettings } from "../../database/repositories/instance-settings-repository";
import { restoreInProgress } from "../../database/repositories/backup-repository";

export type AccessUser = {
  id: string;
  email: string;
  name: string;
  group: string | null;
};

/** The organization a fresh installation's first user owns (created by the first migration). */
export const bootstrapWorkspaceId = "ws_demo";

/**
 * The signed-in user, from Cloudflare Access. When ACCESS_TEAM_DOMAIN and ACCESS_AUD are set, the Access JWT is
 * verified and is the only source of the identity. The headers Access adds are trusted only when
 * ACCESS_TRUST_HEADERS is "true": a freshly deployed Worker is reachable without Access, where anyone could send them.
 * With neither, only an Access application recorded by an earlier version is verified as if it had been set (see
 * learnedIdentity). A request without an identity is refused (401; "access_not_configured" while nothing is set or
 * recorded), unless AUTH_MODE is
 * "development": then it is a local user who owns the demo organization. Signing in also accepts the open invitations
 * for the user's email. While the instance is read-only, signing in writes nothing (see signInWithoutWrites); while a
 * restore runs, nobody signs in.
 */
export function getOrCreateAccessUser(request: Request, env: Env): Promise<AccessUser> {
  // Handlers ask again for the user the router already resolved: sign in once per request.
  let user = resolved.get(request);
  if (!user) {
    user = signIn(request, env);
    resolved.set(request, user);
  }
  return user;
}

const resolved = new WeakMap<Request, Promise<AccessUser>>();

type Identity = { email: string; name: string | null; group: string | null };

/** Who Cloudflare Access says made the request, or null. */
export async function accessIdentity(request: Request, env: Env): Promise<Identity | null> {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  const config = accessJwtConfig(env);
  if (config) return identityOf(await verifyAccessJwt(token, config));
  if (accessMode(env) !== "headers") return learnedIdentity(token, env);
  // An email is one user whatever its case (as OIDC sign-ins and invitations, and users_email_lower in the database).
  const email = request.headers.get("CF-Access-Authenticated-User-Email")?.trim().toLowerCase();
  if (!email) return null;
  return {
    email,
    name: request.headers.get("CF-Access-Authenticated-User-Name"),
    group: request.headers.get("Cf-Access-Groups")?.split(",")[0]?.trim() || null,
  };
}

const identityOf = (verified: AccessIdentity | null): Identity | null =>
  verified
    ? { email: verified.email.trim().toLowerCase(), name: verified.name, group: verified.groups[0] ?? null }
    : null;

/**
 * Without the variables, only an Access application recorded by an earlier version (which learned it from the first
 * sign-in) is accepted, as if the variables were set. A new one is never learned from a request: the Worker cannot tell
 * a token that came through its own Access application from one its sender got from an Access team of their own, so
 * whoever reached it first (on its public workers.dev hostname, say) would own the installation. Until
 * ACCESS_TEAM_DOMAIN and ACCESS_AUD are set, nobody can sign in (docs/deployment.md).
 */
async function learnedIdentity(token: string | null, env: Env): Promise<Identity | null> {
  if (!token || !hasDatabase(env) || accessHalfConfigured(env)) return null;
  const learned = await findLearnedAccessConfig(env);
  return learned ? identityOf(await verifyAccessJwt(token, learned)) : null;
}

/** As accessMode, counting an Access application learned from the first sign-in. */
export async function currentAccessMode(env: Env): Promise<ReturnType<typeof accessMode> | "learned"> {
  const mode = accessMode(env);
  if (mode !== "unconfigured" || !hasDatabase(env) || accessHalfConfigured(env)) return mode;
  return (await findLearnedAccessConfig(env)) ? "learned" : "unconfigured";
}

async function signIn(request: Request, env: Env): Promise<AccessUser> {
  // A managed instance signs in with its identity provider only: never Access, its learning or the local user.
  if (isManagedMode(env)) return signInManaged(request, env);
  const identity = await accessIdentity(request, env);
  // Never fall back to the local user on a deployed Worker: that would make everyone an owner.
  if (!identity && !isDevelopmentMode(env)) {
    const unconfigured = (await currentAccessMode(env)) === "unconfigured";
    // To the log only: anyone can cause this, so it must not write to the database. Never the token itself.
    const sent = request.headers.has("Cf-Access-Jwt-Assertion") ? "refused token" : "no token";
    console.warn(`sign-in refused: ${unconfigured ? "Access not configured" : sent}`);
    throw new ApplicationError(unconfigured ? "access_not_configured" : "unauthenticated", 401);
  }
  const accessEmail = identity?.email ?? null;
  const email = accessEmail ?? "local@example.com";
  const fallbackName = identity?.name ?? email.split("@")[0] ?? email;
  const group = identity?.group ?? null;
  if (!hasDatabase(env)) return { id: await emailUserId(email), email, name: fallbackName, group };
  // The restored rows must be the only ones, and its organization must not get a first owner (docs/backup.md).
  if (await restoreInProgress(env)) throw new ApplicationError("restore_in_progress", 503);
  if ((await instanceSettings(env)).state === "read_only") return signInWithoutWrites(env, email, group);

  // The id is used only if this is a new user: one signed in before is found by email and keeps its id.
  const stored = await createD1UserRepository(env).recordSignIn({
    id: newUserId(),
    email,
    name: fallbackName,
    group,
  });
  const user = { ...stored, group };

  if (!accessEmail) {
    await database(env)
      .db.insertInto("workspace_members")
      .values({ workspace_id: bootstrapWorkspaceId, user_id: user.id, role: "owner" })
      .onConflict((oc) => oc.columns(["workspace_id", "user_id"]).doNothing())
      .execute();
    return user;
  }

  const joined = await admitSignedInUserUseCase(
    user,
    { workspaceId: bootstrapWorkspaceId, onlyEmail: env.INITIAL_OWNER_EMAIL?.trim() || null },
    createMemberUseCasePorts(env),
  ).catch(keepInvitationsAtLimit);
  for (const { workspaceId, invitationId, role } of joined) {
    await createD1AuditLog(env).record({
      workspaceId,
      actorUserId: user.id,
      actorType: "user",
      source: "ui",
      operationId: crypto.randomUUID(),
      action: invitationId ? "invitation.accept" : "workspace.first_owner",
      targetType: invitationId ? "invitation" : "user",
      targetId: invitationId ?? user.id,
      outcome: "success",
      metadata: { role },
    });
  }
  return user;
}

/**
 * Read-only (docs/limits.md): a user who exists signs in as they are, to read; nothing is recorded and invitations
 * wait. Someone new is refused until the instance is active again, since their user cannot be written.
 */
async function signInWithoutWrites(env: Env, email: string, group: string | null): Promise<AccessUser> {
  const stored = await database(env)
    .db.selectFrom("users")
    .select(["id", "email", "name"])
    .where((eb) => eb(eb.fn("lower", ["email"]), "=", email.toLowerCase()))
    .executeTakeFirst();
  if (!stored) throw new ApplicationError("instance_read_only", 503);
  return { id: stored.id, email: stored.email, name: stored.name || (email.split("@")[0] ?? email), group };
}
