/**
 * How HTTP shows a linked GitHub repository: core's GitHubRepository as the JSON clients have always read (snake_case
 * keys, which `json()` turns into camelCase on the way out, as it does for every answer). The one place that knows
 * this shape.
 */
import type { GitHubRepository } from "@projectflare/core/domain/github";

export type GitHubRepositoryJson = {
  id: string;
  github_integration_id: string;
  project_id: string | null;
  owner: string;
  name: string;
  repository_url: string;
  created_at: string;
  updated_at: string;
};

export function presentGitHubRepository(repository: GitHubRepository): GitHubRepositoryJson {
  return {
    id: repository.id,
    github_integration_id: repository.githubIntegrationId,
    project_id: repository.projectId,
    owner: repository.owner,
    name: repository.name,
    repository_url: repository.repositoryUrl,
    created_at: repository.createdAt,
    updated_at: repository.updatedAt,
  };
}

export function presentGitHubRepositories(repositories: GitHubRepository[]): GitHubRepositoryJson[] {
  return repositories.map(presentGitHubRepository);
}
