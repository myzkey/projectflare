import { canOpenProject, effectiveProjectRole, hasProjectRole, isWorkspaceAdmin } from "../../domain/access";
import { type ApiToken, type ApiTokenInput, normalizeApiTokenInput, unusableTokenReason } from "../../domain/api-token";
import { ApplicationError, notFound, projectNotFound, workspaceNotFound } from "../../domain/errors";
import type { ApiTokenUseCasePorts } from "../../ports/api-tokens";
import type { UserRepository } from "../../ports/users";
import type { Actor } from "./access-policy";

/** Who manages tokens: signed in, never with a token (a token caller is told the operation does not exist). */
function tokenManager(actor: Actor<"user" | "token">): string {
  if (actor.token) throw notFound();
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
  if (!workspaceRole) throw workspaceNotFound();
  const normalized = normalizeApiTokenInput(input, new Date(ports.clock.now()));
  if (normalized.projectIds) {
    // A token cannot name a project its user cannot open.
    const reachable = new Set(
      (await ports.access.projectRoles(input.workspaceId, userId))
        .filter((project) => canOpenProject(workspaceRole, project.role))
        .map((project) => project.projectId),
    );
    if (normalized.projectIds.some((id) => !reachable.has(id))) throw projectNotFound();
    // A recording token reports to its projects, which takes an editor there (docs/ai-activity.md).
    if (normalized.purpose === "ai_activity") {
      const roles = new Map(
        (await ports.access.projectRoles(input.workspaceId, userId)).map((project) => [project.projectId, project]),
      );
      const canReport = (id: string) => {
        const role = effectiveProjectRole(workspaceRole, roles.get(id)?.role ?? null);
        return role !== null && hasProjectRole(role, "editor");
      };
      if (!normalized.projectIds.every(canReport)) throw new ApplicationError("forbidden", 403);
    }
  }
  const secret = ports.secrets.create();
  const apiToken: ApiToken = {
    id: ports.ids.create(),
    workspaceId: input.workspaceId,
    userId: userId,
    name: normalized.name,
    tokenPrefix: secret.slice(0, 12),
    accessLevel: normalized.accessLevel,
    purpose: normalized.purpose,
    projectIds: normalized.projectIds,
    expiresAt: normalized.expiresAt,
    revokedAt: null,
    lastUsedAt: null,
    createdAt: ports.clock.now(),
  };
  await ports.tokens.create({ ...apiToken, tokenHash: await ports.secrets.hash(secret) });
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
  const allowed = token && (token.userId === userId || (await isAdminOf(token.workspaceId, userId, ports)));
  if (!token || !allowed) throw new ApplicationError("token_not_found", 404);
  // Revoked, not deleted: audit entries keep pointing at it. The answer gives the time that is stored.
  const revokedAt = token.revokedAt ?? ports.clock.now();
  if (!token.revokedAt) await ports.tokens.revoke(token.id, revokedAt);
  return { ...token, revokedAt };
}

/** The token a bearer secret stands for, if it can be used now and its user still belongs to the organization. */
export async function authenticateApiTokenUseCase(secret: string | null, ports: ApiTokenUseCasePorts) {
  if (!secret) throw new ApplicationError("token_required", 401);
  const token = await ports.tokens.findByHash(await ports.secrets.hash(secret));
  if (!token) throw new ApplicationError("invalid_token", 401);
  const reason = unusableTokenReason(token, new Date(ports.clock.now()));
  if (reason) throw new ApplicationError(reason, 401);
  if (!(await ports.access.workspaceRole(token.workspaceId, token.userId))) {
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
  const user = await ports.users.findById(token.userId);
  if (!user) throw new ApplicationError("invalid_token", 401);
  return { token, user };
}
