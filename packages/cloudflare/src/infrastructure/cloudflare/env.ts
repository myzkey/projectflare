import type { AutomationQueueMessage, ProjectFlareQueueMessage } from "@projectflare/core/ports/queue";
import type { SqlDatabase } from "../database/database";
import type { AutomationQueueMessageJson } from "../task-event-json";

/** A queue message as it is sent: an automation's trigger events under the names they have always been sent with. */
export type QueuedMessage = Exclude<ProjectFlareQueueMessage, AutomationQueueMessage> | AutomationQueueMessageJson;

export type Env = {
  ASSETS?: Fetcher;
  /** D1, the default database. */
  DB?: D1Database;
  /** "d1" (default) or "postgres" (through HYPERDRIVE). */
  DATABASE_DRIVER?: string;
  /** Hyperdrive in front of a PostgreSQL database, used when DATABASE_DRIVER is "postgres". */
  HYPERDRIVE?: Hyperdrive;
  /**
   * A database given from outside (tests, or another host): used instead of DB/HYPERDRIVE.
   * Set per request by `withDatabase`, so connections never outlive the request.
   */
  SQL?: SqlDatabase;
  FILES?: R2Bucket;
  PROJECTFLARE_QUEUE?: Queue<QueuedMessage>;
  /** Limits requests per caller (see request-guards.ts); without the binding nothing is limited. */
  RATE_LIMITER?: RateLimit;
  GITHUB_WEBHOOK_SECRET?: string;
  /**
   * "access" (the default) signs users in only through Cloudflare Access and refuses requests without it.
   * "development" lets a request without Access act as a local owner, and lets webhooks skip their secrets:
   * set it only for `wrangler dev` and tests, never on a deployed Worker. "managed" signs people in with an OIDC ID
   * token instead of Access (see MANAGED_INSTANCE_ID).
   */
  AUTH_MODE?: string;
  /**
   * Managed mode (AUTH_MODE "managed", docs/adr/0001-managed-mode-authentication.md): people sign in with an OIDC ID
   * token of the identity provider below. All five are required: with one missing, every request is refused.
   */
  MANAGED_INSTANCE_ID?: string;
  /** The issuer (an https:// URL), compared exactly with the token's `iss`. */
  OIDC_ISSUER?: string;
  /** The audience (client id) the token must name in `aud`. */
  OIDC_AUDIENCE?: string;
  /** Where the issuer's signing keys are (an https:// JWKS URL). */
  OIDC_JWKS_URL?: string;
  /** The control plane's secret for the provisioning endpoints: never a customer's credential. */
  PROVISIONING_SECRET?: string;
  /** Cloudflare Access team domain (e.g. "acme.cloudflareaccess.com"); with ACCESS_AUD, Access JWTs are verified. */
  ACCESS_TEAM_DOMAIN?: string;
  /** The Application Audience (AUD) tag of the Access application in front of this Worker. */
  ACCESS_AUD?: string;
  /**
   * "true" trusts the identity headers Cloudflare Access adds without verifying its JWT. Only for a Worker that can
   * be reached solely through Access; otherwise anyone can send the headers. Without it and without
   * ACCESS_TEAM_DOMAIN and ACCESS_AUD, nobody can sign in (the app shows how to set Access up).
   */
  ACCESS_TRUST_HEADERS?: string;
  /**
   * The email of the person who becomes the first owner. Set it (with ACCESS_TEAM_DOMAIN and ACCESS_AUD) before the
   * Worker can be reached, and nobody else can claim the installation: without it, the first to sign in owns it. It
   * is read only while the installation has no members.
   */
  INITIAL_OWNER_EMAIL?: string;
  /** The deployed version, set by the deploy script (`git describe`), shown by /api/health. */
  APP_VERSION?: string;
  /** The build id (commit), compared by scripts/cloudflare/verify.ts with what was just deployed. */
  BUILD_ID?: string;
  CF_VERSION_METADATA?: { id: string; tag?: string; timestamp?: string };
  /** The release tag deployed (set by the deploy script when it deployed a release). */
  RELEASE_TAG?: string;
  /** The full commit deployed (set by the deploy script). */
  SOURCE_COMMIT?: string;
  /**
   * "off" stops the Worker from asking GitHub for the latest official release and its metadata (docs/updates.md).
   * Updating from the app needs that answer, so it is off too. Anything else, or nothing, leaves the check on.
   */
  UPDATE_CHECK?: string;
  /**
   * The Workers Builds deploy hook of this Worker (a secret): POSTing it starts a build, which carries out an update
   * asked for in the app. Without it, updating from the app is not possible.
   */
  DEPLOY_HOOK_URL?: string;
  /** "stable" or "edge": the update channel this installation follows. */
  UPDATE_CHANNEL?: string;
  /**
   * Where the opt-in version report is sent (docs/operations.md, "Version report"): a plain https address. There is
   * no default: without it nothing can be sent, whatever an admin chose.
   */
  VERSION_REPORT_URL?: string;
  /**
   * "off" forces the version report off and wins over the admin's choice in the app. Anything else, or nothing,
   * leaves the choice to the app, where it is off until an admin says yes. Separate from UPDATE_CHECK.
   */
  VERSION_REPORT?: string;
  /** Cloudflare Email Service binding for invitation emails (optional). */
  EMAIL?: { send(message: EmailSendMessage): Promise<{ messageId: string }> };
  /** Sender address on a domain onboarded to Email Service, e.g. invites@example.com. */
  INVITE_FROM_EMAIL?: string;
};

type EmailAddress = string | { email: string; name?: string };

type EmailSendMessage = {
  to: EmailAddress | EmailAddress[];
  from: EmailAddress;
  subject: string;
  html?: string;
  text?: string;
};

/** How the Worker learns who signs in: a verified Access JWT, trusted Access headers, or not set up yet. */
export function accessMode(
  env: Pick<Env, "ACCESS_TEAM_DOMAIN" | "ACCESS_AUD" | "ACCESS_TRUST_HEADERS">,
): "jwt" | "headers" | "unconfigured" {
  if (env.ACCESS_TEAM_DOMAIN?.trim() && env.ACCESS_AUD?.trim()) return "jwt";
  if (accessHalfConfigured(env)) return "unconfigured";
  return env.ACCESS_TRUST_HEADERS?.trim() === "true" ? "headers" : "unconfigured";
}

/** Only one of the two Access variables is set: nobody can sign in until the other is, rather than by other means. */
function accessHalfConfigured(env: Pick<Env, "ACCESS_TEAM_DOMAIN" | "ACCESS_AUD">): boolean {
  return Boolean(env.ACCESS_TEAM_DOMAIN?.trim()) !== Boolean(env.ACCESS_AUD?.trim());
}

/**
 * True only when the operator opted in to development behaviour (local user, webhooks without secrets). Never on a
 * Worker the deploy script deployed, which has a build id: AUTH_MODE set there by mistake would make every visitor
 * an owner.
 */
export function isDevelopmentMode(env: Pick<Env, "AUTH_MODE" | "BUILD_ID" | "CF_VERSION_METADATA">): boolean {
  // "development" only: managed mode, or any other value, never falls back to the local user.
  return env.AUTH_MODE === "development" && !env.BUILD_ID && !env.CF_VERSION_METADATA?.id;
}

export type ManagedAuthConfig = { instanceId: string; issuer: string; audience: string; jwksUrl: string };

/** An instance a control plane runs: signed in with OIDC ID tokens, never through Access or the development user. */
export function isManagedMode(env: Pick<Env, "AUTH_MODE">): boolean {
  return env.AUTH_MODE?.trim() === "managed";
}

const httpsUrl = (value: string | undefined) => {
  const text = value?.trim();
  if (!text) return null;
  try {
    return new URL(text).protocol === "https:" ? text : null;
  } catch {
    return null;
  }
};

/** Managed mode's settings, or null when one is missing or not an https URL (then nobody can sign in). */
export function managedAuthConfig(env: Env): ManagedAuthConfig | null {
  const instanceId = env.MANAGED_INSTANCE_ID?.trim();
  const issuer = httpsUrl(env.OIDC_ISSUER);
  const audience = env.OIDC_AUDIENCE?.trim();
  const jwksUrl = httpsUrl(env.OIDC_JWKS_URL);
  if (!instanceId || !issuer || !audience || !jwksUrl || !env.PROVISIONING_SECRET?.trim()) return null;
  return { instanceId, issuer, audience, jwksUrl };
}

/** The check for official releases is on unless the installation set UPDATE_CHECK to off. */
export function isUpdateCheckEnabled(env: Pick<Env, "UPDATE_CHECK">): boolean {
  return !["off", "false", "0"].includes(env.UPDATE_CHECK?.trim().toLowerCase() ?? "");
}

/** The installation forced the version report off (VERSION_REPORT=off): the app's setting cannot switch it on. */
export function isVersionReportForcedOff(env: Pick<Env, "VERSION_REPORT">): boolean {
  return ["off", "false", "0"].includes(env.VERSION_REPORT?.trim().toLowerCase() ?? "");
}
