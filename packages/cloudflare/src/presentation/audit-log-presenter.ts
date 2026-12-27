/**
 * How HTTP shows the organization's audit log: core's AuditLogRecord as the JSON clients have always read (snake_case
 * keys, which `json()` turns into camelCase on the way out, as it does for every answer; its metadata as the JSON
 * text it was written as). The one place that knows this shape.
 */
import type { AuditLogRecord } from "@projectflare/core/ports/audit";

export function presentAuditLogRecords(records: AuditLogRecord[]) {
  return records.map((record) => ({
    id: record.id,
    project_id: record.projectId,
    actor_user_id: record.actorUserId,
    actor_name: record.actorName,
    actor_type: record.actorType,
    token_id: record.tokenId,
    source: record.source,
    operation_id: record.operationId,
    action: record.action,
    target_type: record.targetType,
    target_id: record.targetId,
    tool_name: record.toolName,
    outcome: record.outcome,
    metadata_json: record.metadataJson,
    created_at: record.createdAt,
  }));
}
