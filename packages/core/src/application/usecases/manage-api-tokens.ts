import { canOpenProject, isWorkspaceAdmin } from "../../domain/access";
import { type ApiToken, type ApiTokenInput, normalizeApiTokenInput, unusableTokenReason } from "../../domain/api-token";
import { ApplicationError } from "../../domain/errors";
import type { ApiTokenUseCasePorts } from "../../ports/api-tokens";
import type { UserRepository } from "../../ports/users";
import type { Actor } from "./access-policy";

/** Who manages tokens: signed in, never with a token (a token caller is told the operation does not exist). */
function tokenManager(actor: Actor<"user" | "token">): string {
  if (actor.token) throw new ApplicationError("not_found", 404);
  return actor.user.id;
}

async function isAdminOf(workspaceId: string, userId: string, ports: ApiTokenUseCasePorts) {
  return isWorkspaceAdmin(await ports.access.workspaceRole(workspaceId, userId));
}

/** Creates a token for the signed-in user. The returned `token` is the only time its secret is shown. */
export async function createApiTokenUseCase(
  input: ApiTokenInput & { workspaceId: string; actor: Actor<"user" | "token"> },
  ports: ApiTokenUseCasePorts,
): Promise<{ token: string; apiToken: ApiToken }> {
  const userId = tokenManager(input.actor);
  const workspaceRole = await ports.access.workspaceRole(input.workspaceId, userId);
  if (!workspaceRole) throw new ApplicationError("workspace_not_found", 404);
  const normalized = normalizeApiTokenInput(input, new Date(ports.clock.now()));
  if (normalized.projectIds) {
    // A token cannot name a project its user cannot open.
    const reachable = new Set(
      (await ports.access.projectRoles(input.workspaceId, userId))
        .filter((project) => canOpenProject(workspaceRole, project.role))
        .map((project) => project.project_id),
    );
    if (normalized.projectIds.some((id) => !reachable.has(id))) throw new ApplicationError("project_not_found", 404);
  }
  const secret = ports.secrets.create();
  const apiToken: ApiToken = {
    id: ports.ids.create(),
    workspace_id: input.workspaceId,
    user_id: userId,
    name: normalized.name,
    token_prefix: secret.slice(0, 12),
    access_level: normalized.accessLevel,
    project_ids: normalized.projectIds,
    expires_at: normalized.expiresAt,
    revoked_at: null,
    last_used_at: null,
    created_at: ports.clock.now(),
  };
  await ports.tokens.create({ ...apiToken, token_hash: await ports.secrets.hash(secret) });
  return { token: secret, apiToken };
}

/** The user's own tokens; organization admins see everyone's, to revoke them. */
export async function listApiTokensUseCase(
  input: { workspaceId: string; actor: Actor<"user" | "token"> },
  ports: ApiTokenUseCasePorts,
): Promise<ApiToken[]> {
  const userId = tokenManager(input.actor);
  const admin = await isAdminOf(input.workspaceId, userId, ports);
  return ports.tokens.listByWorkspace(input.workspaceId, admin ? null : userId);
}

export async function revokeApiTokenUseCase(
  input: { tokenId: string; actor: Actor<"user" | "token"> },
  ports: ApiTokenUseCasePorts,
): Promise<ApiToken> {
  const userId = tokenManager(input.actor);
  const token = await ports.tokens.findById(input.tokenId);
  const allowed = token && (token.user_id === userId || (await isAdminOf(token.workspace_id, userId, ports)));
  if (!token || !allowed) throw new ApplicationError("token_not_found", 404);
  // Revoked, not deleted: audit entries keep pointing at it.
  if (!token.revoked_at) await ports.tokens.revoke(token.id, ports.clock.now());
  return { ...token, revoked_at: token.revoked_at ?? ports.clock.now() };
}

/** The token a bearer secret stands for, if it can be used now and its user still belongs to the organization. */
export async function authenticateApiTokenUseCase(secret: string | null, ports: ApiTokenUseCasePorts) {
  if (!secret) throw new ApplicationError("token_required", 401);
  const token = await ports.tokens.findByHash(await ports.secrets.hash(secret));
  if (!token) throw new ApplicationError("invalid_token", 401);
  const reason = unusableTokenReason(token, new Date(ports.clock.now()));
  if (reason) throw new ApplicationError(reason, 401);
  if (!(await ports.access.workspaceRole(token.workspace_id, token.user_id))) {
    throw new ApplicationError("invalid_token", 401);
  }
  await ports.tokens.touch(token.id, ports.clock.now());
  return token;
}

/**
 * A token caller (Remote MCP): the token, checked as `authenticateApiTokenUseCase` does, and the person it acts for.
 * A token whose user is gone is refused like an unknown one (`invalid_token`).
 */
export async function authenticateTokenCallerUseCase(
  secret: string | null,
  ports: ApiTokenUseCasePorts & { users: Pick<UserRepository, "findById"> },
) {
  const token = await authenticateApiTokenUseCase(secret, ports);
  const user = await ports.users.findById(token.user_id);
  if (!user) throw new ApplicationError("invalid_token", 401);
  return { token, user };
}
