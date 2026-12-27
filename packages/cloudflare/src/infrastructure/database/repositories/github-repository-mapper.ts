/**
 * A linked GitHub repository's row and core's GitHubRepository entity, for D1 and PostgreSQL alike (the same
 * columns): the one place that knows `github_repositories`' columns (snake_case). The upsert that writes one is a
 * guarded statement of its own (github-repository.ts) and takes its values from `gitHubRepositoryToRow`.
 */
import type { GitHubRepository } from "@projectflare/core/domain/github";
import { sqlTimestamp } from "../database";

export type GitHubRepositoryRow = {
  id: string;
  github_integration_id: string;
  project_id: string | null;
  owner: string;
  name: string;
  repository_url: string;
  created_at: string;
  updated_at: string;
};

export const gitHubRepositoryColumns = [
  "r.id",
  "r.github_integration_id",
  "r.project_id",
  "r.owner",
  "r.name",
  "r.repository_url",
  "r.created_at",
  "r.updated_at",
] as const;

export function gitHubRepositoryFromRow(row: GitHubRepositoryRow): GitHubRepository {
  return {
    id: row.id,
    githubIntegrationId: row.github_integration_id,
    projectId: row.project_id,
    owner: row.owner,
    name: row.name,
    repositoryUrl: row.repository_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function gitHubRepositoryToRow(repository: GitHubRepository): GitHubRepositoryRow {
  return {
    id: repository.id,
    github_integration_id: repository.githubIntegrationId,
    project_id: repository.projectId,
    owner: repository.owner,
    name: repository.name,
    repository_url: repository.repositoryUrl,
    created_at: sqlTimestamp(repository.createdAt),
    updated_at: sqlTimestamp(repository.updatedAt),
  };
}
