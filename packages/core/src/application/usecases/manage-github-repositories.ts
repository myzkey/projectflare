import { ApplicationError } from "../../domain/errors";
import { type GitHubRepository, parseGitHubRepositoryRef } from "../../domain/github";
import { parseId, parseOptional } from "../../domain/values";
import type { GitHubRepositoryUseCasePorts } from "../../ports/github-repositories";
import type { Actor } from "./access-policy";

/** The organization's repositories, but those linked to a project only to people who can open the project. */
export async function listGitHubRepositoriesUseCase(
  workspaceId: string,
  actor: Actor<"visibleProjects">,
  ports: GitHubRepositoryUseCasePorts,
): Promise<GitHubRepository[]> {
  const repositories = await ports.repositories.listRepositories(workspaceId);
  const projectIds = [...new Set(repositories.flatMap((repository) => repository.project_id ?? []))];
  const visible = new Set(
    (await actor.visibleProjects(projectIds.map((id) => ({ id, workspace_id: workspaceId })))).map(({ id }) => id),
  );
  return repositories.filter((repository) => !repository.project_id || visible.has(repository.project_id));
}

/**
 * Links a repository to a project of the organization (or, without a project, records it linked to none). Its
 * webhooks then change that project, so both sides are checked: the project is the organization's own, and the
 * repository is not already another organization's, whose issues would otherwise start arriving here.
 *
 * A delivery to the installation-wide URL is signed with the one installation-wide secret, so nothing in it says
 * which organization it is for: a repository belongs to the first organization that records it, with or without a
 * project, until that organization deletes its record. Giving it up by linking it to no project does not free
 * it, or another organization could take it in between and receive its issues. The checks below give the error;
 * the write itself checks again atomically, so two organizations linking one repository at once cannot both win.
 */
export async function createGitHubRepositoryUseCase(
  input: {
    workspaceId: string;
    projectId?: unknown;
    owner?: unknown;
    name?: unknown;
    repositoryUrl?: unknown;
  },
  ports: GitHubRepositoryUseCasePorts,
): Promise<GitHubRepository> {
  const {
    owner,
    name,
    url: repositoryUrl,
  } = parseGitHubRepositoryRef({
    owner: input.owner,
    name: input.name,
    url: input.repositoryUrl,
  });
  const projectId = parseOptional(input.projectId, (value) => parseId(value, { field: "projectId" })) ?? null;
  if (projectId && !(await ports.repositories.projectInWorkspace(projectId, input.workspaceId))) {
    throw new ApplicationError("project_not_found", 404);
  }
  const elsewhere = await ports.repositories.heldElsewhere(input.workspaceId, owner, name);
  // Older versions let two organizations record one repository: the one that already has it may still change its
  // own record, but not link it to a project while the other links it to one of its own.
  if (
    (elsewhere === "linked" && projectId) ||
    (elsewhere && !(await ports.repositories.recordedHere(input.workspaceId, owner, name)))
  ) {
    throw new ApplicationError("github_repository_linked_elsewhere", 409);
  }

  const integrationId = await ports.repositories.ensureIntegration(input.workspaceId);
  const now = ports.clock.now();
  const repository: GitHubRepository = {
    id: ports.ids.create(),
    github_integration_id: integrationId,
    project_id: projectId,
    owner,
    name,
    repository_url: repositoryUrl,
    created_at: now,
    updated_at: now,
  };

  if (!(await ports.repositories.upsertRepository(repository, input.workspaceId))) {
    throw new ApplicationError("github_repository_linked_elsewhere", 409);
  }
  if (projectId) {
    await ports.repositories.linkProjectRepository(input.workspaceId, projectId, repositoryUrl, now);
  }
  return repository;
}

/**
 * Deletes the organization's record of a repository: its webhooks stop changing the project, and another
 * organization may then link it. This is how a repository moves to another organization.
 */
export async function deleteGitHubRepositoryUseCase(
  input: { workspaceId: string; repositoryId: string },
  ports: GitHubRepositoryUseCasePorts,
): Promise<void> {
  if (!(await ports.repositories.deleteRepository(input.workspaceId, input.repositoryId))) {
    throw new ApplicationError("github_repository_not_found", 404);
  }
}

/** The path of an organization's own GitHub webhook URL. */
export const githubWebhookPath = (integrationId: string) => `/api/webhooks/github/${integrationId}`;

export type GitHubWebhookInfo = {
  /** The integration the URL names; null until a secret has been made. */
  id: string | null;
  path: string | null;
  configured: boolean;
  created_at: string | null;
};

/** The organization's own GitHub webhook URL, without its secret (shown only when it is made). */
export async function getGitHubWebhookUseCase(
  workspaceId: string,
  ports: GitHubRepositoryUseCasePorts,
): Promise<GitHubWebhookInfo> {
  const webhook = await ports.repositories.findWebhook(workspaceId);
  if (!webhook?.nonce) return { id: null, path: null, configured: false, created_at: null };
  return {
    id: webhook.integrationId,
    path: githubWebhookPath(webhook.integrationId),
    configured: true,
    created_at: webhook.createdAt,
  };
}

/**
 * Makes the organization's GitHub webhook secret, or a new one in place of the old, which stops working at once.
 * Deliveries to its URL signed with it change only the organization's own repositories. The secret is returned
 * this once.
 */
export async function rotateGitHubWebhookSecretUseCase(
  workspaceId: string,
  ports: GitHubRepositoryUseCasePorts,
): Promise<GitHubWebhookInfo & { id: string; path: string; secret: string }> {
  const nonce = ports.webhookSecrets.createNonce();
  const existing = await ports.repositories.findWebhook(workspaceId);
  const integrationId = existing?.integrationId ?? (await ports.repositories.ensureIntegration(workspaceId));
  const secret = await ports.webhookSecrets.derive(integrationId, nonce);
  if (!secret) throw new ApplicationError("github_webhook_secret_not_configured", 503);
  const createdAt = ports.clock.now();
  await ports.repositories.saveWebhookNonce(integrationId, nonce, createdAt);
  return { id: integrationId, path: githubWebhookPath(integrationId), configured: true, created_at: createdAt, secret };
}
