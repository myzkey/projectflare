import type { GitHubOwner, GitHubRepository, GitHubRepositoryName } from "../domain/github";
import type { HttpUrl } from "../domain/values";
import type { Clock } from "./clock";

export type GitHubRepositoryStore = {
  listRepositories(workspaceId: string): Promise<GitHubRepository[]>;
  /** The id of the organization's integration, made with `newId` when it has none. */
  ensureIntegration(workspaceId: string, newId: string): Promise<string>;
  /**
   * Records the repository for the organization, or changes its record, in one atomic write: false (nothing written)
   * when another organization holds it, even if it took it a moment ago. An organization that already has a record
   * (older versions let two have one) may change it, but not link it to a project while another links it to one.
   */
  upsertRepository(repository: GitHubRepository, workspaceId: string): Promise<boolean>;
  projectInWorkspace(projectId: string, workspaceId: string): Promise<boolean>;
  /**
   * Whether another organization holds the repository (GitHub names ignore case): "linked" when it links it to one
   * of its projects, "recorded" when it only has it without one, null when no other organization has it.
   */
  heldElsewhere(
    workspaceId: string,
    owner: GitHubOwner,
    name: GitHubRepositoryName,
  ): Promise<"linked" | "recorded" | null>;
  /** Whether the organization itself has a record of the repository (GitHub names ignore case). */
  recordedHere(workspaceId: string, owner: GitHubOwner, name: GitHubRepositoryName): Promise<boolean>;
  /** Deletes one of the organization's repository records; false when it has none with that id. */
  deleteRepository(workspaceId: string, repositoryId: string): Promise<boolean>;
  /** Sets the project's repository link; `now` (the use case's clock time) is the project's `updated_at`. */
  linkProjectRepository(workspaceId: string, projectId: string, repositoryUrl: HttpUrl, now: string): Promise<void>;
  /** The organization's integration with a webhook secret, else its first one; null when it has none. */
  findWebhook(workspaceId: string): Promise<GitHubWebhookRecord | null>;
  /** Stores the random value an organization's webhook secret is derived from (a new one rotates the secret). */
  saveWebhookNonce(integrationId: string, nonce: string, createdAt: string): Promise<void>;
};

export type GitHubWebhookRecord = { integrationId: string; nonce: string | null; createdAt: string | null };

export type GitHubRepositoryUseCasePorts = {
  ids: {
    create(): string;
  };
  clock: Clock;
  repositories: GitHubRepositoryStore;
  webhookSecrets: {
    /** A new random value to derive a secret from. */
    createNonce(): string;
    /** The secret for an integration and value; null when the installation has no GITHUB_WEBHOOK_SECRET. */
    derive(integrationId: string, nonce: string): Promise<string | null>;
  };
};
