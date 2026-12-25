import { ApplicationError } from "../../domain/errors";
import type { GitHubRepository } from "../../domain/github";
import type { GitHubRepositoryUseCasePorts } from "../../ports/github-repositories";

export async function listGitHubRepositoriesUseCase(
  workspaceId: string,
  ports: GitHubRepositoryUseCasePorts,
): Promise<GitHubRepository[]> {
  return ports.repositories.listRepositories(workspaceId);
}

/**
 * Links a repository to a project of the organization (or, without a project, records it linked to none). Its
 * webhooks then change that project, so both sides are checked: the project is the organization's own, and the
 * repository is not already another organization's, whose issues would otherwise start arriving here.
 */
export async function createGitHubRepositoryUseCase(
  input: {
    workspaceId: string;
    projectId?: string | null;
    owner?: string | null;
    name?: string | null;
    repositoryUrl?: string | null;
  },
  ports: GitHubRepositoryUseCasePorts,
): Promise<GitHubRepository> {
  const owner = input.owner?.trim();
  const name = input.name?.trim();
  if (!owner || !name) throw new ApplicationError("github_owner_and_name_required", 400);
  if (!/^[\w-]{1,100}$/.test(owner) || !/^[\w.-]{1,100}$/.test(name)) {
    throw new ApplicationError("invalid_github_repository", 400);
  }
  const repositoryUrl = input.repositoryUrl?.trim() || `https://github.com/${owner}/${name}`;
  if (!repositoryUrl.startsWith("https://") || !URL.canParse(repositoryUrl)) {
    throw new ApplicationError("invalid_github_repository", 400);
  }
  const projectId = input.projectId || null;
  if (projectId) {
    if (!(await ports.repositories.projectInWorkspace(projectId, input.workspaceId))) {
      throw new ApplicationError("project_not_found", 404);
    }
    if (await ports.repositories.linkedElsewhere(input.workspaceId, owner, name)) {
      throw new ApplicationError("github_repository_linked_elsewhere", 409);
    }
  }

  const integrationId = await ports.repositories.ensureIntegration(input.workspaceId);
  const repository: GitHubRepository = {
    id: ports.ids.create(),
    github_integration_id: integrationId,
    project_id: projectId,
    owner,
    name,
    repository_url: repositoryUrl,
    created_at: ports.clock.now(),
    updated_at: ports.clock.now(),
  };

  await ports.repositories.upsertRepository(repository);
  if (projectId) {
    await ports.repositories.linkProjectRepository(input.workspaceId, projectId, repository.repository_url);
  }
  return repository;
}
