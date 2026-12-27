/**
 * An audit log entry as its page reads it (with the actor's name) and core's AuditLogRecord, for D1 and PostgreSQL
 * alike (the same columns): the one place that knows what the page reads of `audit_logs`' columns (snake_case).
 * Writing an entry (`record`) takes core's AuditEntry and stays in the repository with its guards.
 */
import type { AuditLogRecord } from "@projectflare/core/ports/audit";

export type AuditLogRecordRow = {
  id: string;
  project_id: string | null;
  actor_user_id: string | null;
  actor_name: string | null;
  actor_type: string;
  token_id: string | null;
  source: string;
  operation_id: string | null;
  action: string;
  target_type: string;
  target_id: string | null;
  tool_name: string | null;
  outcome: string;
  metadata_json: string | null;
  created_at: string;
};

export function auditLogRecordFromRow(row: AuditLogRecordRow): AuditLogRecord {
  return {
    id: row.id,
    projectId: row.project_id,
    actorUserId: row.actor_user_id,
    actorName: row.actor_name,
    actorType: row.actor_type,
    tokenId: row.token_id,
    source: row.source,
    operationId: row.operation_id,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    toolName: row.tool_name,
    outcome: row.outcome,
    metadataJson: row.metadata_json,
    createdAt: row.created_at,
  };
}
