import type { ProjectRole, WorkspaceRole } from "../domain/access";
import type { ApiToken } from "../domain/api-token";
import type { Clock } from "./clock";

export type StoredApiToken = ApiToken & { token_hash: string };

export type ApiTokenRepository = {
  create(token: StoredApiToken): Promise<void>;
  listByWorkspace(workspaceId: string, userId: string | null): Promise<ApiToken[]>;
  findById(id: string): Promise<ApiToken | null>;
  findByHash(hash: string): Promise<ApiToken | null>;
  revoke(id: string, at: string): Promise<void>;
  /** Records use, at most once an hour per token so reads do not turn into writes. */
  touch(id: string, at: string): Promise<void>;
};

export type ApiTokenUseCasePorts = {
  ids: { create(): string };
  clock: Clock;
  secrets: { create(): string; hash(value: string): Promise<string> };
  tokens: ApiTokenRepository;
  /** Where the user stands (roles as facts): what they may reach is the use cases' to decide. */
  access: {
    workspaceRole(workspaceId: string, userId: string): Promise<WorkspaceRole | null>;
    /** Every project of the organization with the user's role in it (null: none). */
    projectRoles(workspaceId: string, userId: string): Promise<{ project_id: string; role: ProjectRole | null }[]>;
  };
};
