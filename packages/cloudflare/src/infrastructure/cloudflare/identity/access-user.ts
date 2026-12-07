import { admitSignedInUserUseCase } from "../../../../../core/src/application/usecases/manage-members";
import { createMemberUseCasePorts } from "../d1/member-repository";
import { createD1UserRepository } from "../d1/user-repository";
import type { Env } from "../env";
import { stableId } from "../ids";

export type AccessUser = {
  id: string;
  email: string;
  name: string;
  group: string | null;
};

/** The organization a fresh installation's first user owns (created by the first migration). */
export const bootstrapWorkspaceId = "ws_demo";

/**
 * The signed-in user, from the headers Cloudflare Access adds. Without them (local development) it is a local user
 * who owns the demo organization. Signing in also accepts the open invitations for the user's email.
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

async function signIn(request: Request, env: Env): Promise<AccessUser> {
  const accessEmail = request.headers.get("CF-Access-Authenticated-User-Email");
  const email = accessEmail ?? "local@example.com";
  const fallbackName = request.headers.get("CF-Access-Authenticated-User-Name") ?? email.split("@")[0];
  const group = request.headers.get("Cf-Access-Groups")?.split(",")[0]?.trim() || null;
  if (!env.DB) return { id: stableId("usr", email), email, name: fallbackName, group };

  const stored = await createD1UserRepository(env).recordSignIn({
    id: stableId("usr", email),
    email,
    name: fallbackName,
    group,
  });
  const user = { ...stored, group };

  if (!accessEmail) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO workspace_members (workspace_id, user_id, role)
       VALUES (?, ?, 'owner')`,
    )
      .bind(bootstrapWorkspaceId, user.id)
      .run();
    return user;
  }

  await admitSignedInUserUseCase(user, bootstrapWorkspaceId, createMemberUseCasePorts(env));
  return user;
}
