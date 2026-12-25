import type { GitHubRepository } from "../domain/github";

export type GitHubRepositoryStore = {
  listRepositories(workspaceId: string): Promise<GitHubRepository[]>;
  ensureIntegration(workspaceId: string): Promise<string>;
  upsertRepository(repository: GitHubRepository): Promise<void>;
  projectInWorkspace(projectId: string, workspaceId: string): Promise<boolean>;
  /** Whether another organization links the repository to one of its projects (GitHub names ignore case). */
  linkedElsewhere(workspaceId: string, owner: string, name: string): Promise<boolean>;
  linkProjectRepository(workspaceId: string, projectId: string, repositoryUrl: string): Promise<void>;
};

export type GitHubRepositoryUseCasePorts = {
  ids: {
    create(): string;
  };
  clock: {
    now(): string;
  };
  repositories: GitHubRepositoryStore;
};
