/** "cli": a request to /api/cli/ with an API token (docs/api-cli.md); "api": the managed control plane. */
export type AuditSource = "ui" | "api" | "mcp" | "cli" | "webhook" | "automation";
export type AuditActorType = "user" | "token" | "system" | "automation";

export type AuditEntry = {
  workspaceId: string | null;
  projectId?: string | null;
  actorUserId: string | null;
  actorType: AuditActorType;
  tokenId?: string | null;
  source: AuditSource;
  operationId: string;
  action: string;
  targetType: string;
  targetId?: string | null;
  toolName?: string | null;
  outcome: "success" | "failure";
  metadata?: Record<string, unknown> | null;
};

export type AuditLog = {
  record(entry: AuditEntry): Promise<void>;
};

/** An entry of the organization's audit log as its page lists it, with the actor's name. */
export type AuditLogRecord = {
  id: string;
  projectId: string | null;
  actorUserId: string | null;
  actorName: string | null;
  actorType: string;
  tokenId: string | null;
  source: string;
  operationId: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  toolName: string | null;
  outcome: string;
  /** What else was recorded, as the JSON text it was written as. */
  metadataJson: string | null;
  createdAt: string;
};

export type AuditLogQuery = {
  workspaceId: string;
  /** Only entries from this source; null: all. */
  source: string | null;
  /** Only entries written before this time (the previous page's last `createdAt`); null: the newest. */
  before: string | null;
  limit: number;
};

/** Reads the audit log: an organization's entries, newest first. */
export type AuditLogReader = {
  list(query: AuditLogQuery): Promise<AuditLogRecord[]>;
};

/** The organization an audited change belongs to, found from what the request names. */
export type AuditScopes = {
  workspaceOfProject(projectId: string): Promise<string | null>;
  workspaceOfInvitation(invitationId: string): Promise<string | null>;
};
