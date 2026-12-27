import { signInByEmailUseCase } from "@projectflare/core/application/usecases/sign-in";
import { ApplicationError } from "@projectflare/core/domain/errors";
import { createEmailSignInPorts, findLearnedAccessConfig } from "../../adapters";
import { accessHalfConfigured, accessMode, type Env, isDevelopmentMode, isManagedMode } from "../env";
import { type AccessIdentity, accessJwtConfig, verifyAccessJwt } from "./access-jwt";
import { signInManaged } from "./managed-user";
import { warnInvitationsWaiting } from "./invitation-limit";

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
 * for the user's email. While the instance is read-only, signing in writes nothing; while a restore runs, nobody
 * signs in (both decided by signInByEmailUseCase).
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
  // The demo (no database) has recorded none.
  if (!token || accessHalfConfigured(env)) return null;
  const learned = await findLearnedAccessConfig(env);
  return learned ? identityOf(await verifyAccessJwt(token, learned)) : null;
}

/** As accessMode, counting an Access application learned from the first sign-in. */
export async function currentAccessMode(env: Env): Promise<ReturnType<typeof accessMode> | "learned"> {
  const mode = accessMode(env);
  if (mode !== "unconfigured" || accessHalfConfigured(env)) return mode;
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
  // Whether this may write anything (a restore, read-only) is core's decision (sign-in.ts). The demo (no database)
  // records nobody: its users are known by their email's id.
  const { user, invitationsWaiting } = await signInByEmailUseCase(
    { email, name: fallbackName, group },
    accessEmail
      ? { kind: "access", workspaceId: bootstrapWorkspaceId, onlyEmail: env.INITIAL_OWNER_EMAIL?.trim() || null }
      : { kind: "development", workspaceId: bootstrapWorkspaceId },
    createEmailSignInPorts(env),
  );
  if (invitationsWaiting) warnInvitationsWaiting();
  return { ...user, group };
}
