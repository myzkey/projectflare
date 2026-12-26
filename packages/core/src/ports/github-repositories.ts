import type { GitHubRepository } from "../domain/github";

export type GitHubRepositoryStore = {
  listRepositories(workspaceId: string): Promise<GitHubRepository[]>;
  ensureIntegration(workspaceId: string): Promise<string>;
  upsertRepository(repository: GitHubRepository): Promise<void>;
  projectInWorkspace(projectId: string, workspaceId: string): Promise<boolean>;
  /**
   * Whether another organization holds the repository (GitHub names ignore case): "linked" when it links it to one
   * of its projects, "recorded" when it only has it without one, null when no other organization has it.
   */
  heldElsewhere(workspaceId: string, owner: string, name: string): Promise<"linked" | "recorded" | null>;
  /** Whether the organization itself has a record of the repository (GitHub names ignore case). */
  recordedHere(workspaceId: string, owner: string, name: string): Promise<boolean>;
  /** Deletes one of the organization's repository records; false when it has none with that id. */
  deleteRepository(workspaceId: string, repositoryId: string): Promise<boolean>;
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
