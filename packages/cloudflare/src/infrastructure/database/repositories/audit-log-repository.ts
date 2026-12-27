import type { AuditLog, AuditLogReader, AuditScopes } from "@projectflare/core/ports/audit";
import { auditLogRecordFromRow, type AuditLogRecordRow } from "./audit-log-mapper";
import type { Clock } from "@projectflare/core/ports/clock";
import { database, sqlTimestamp } from "../database";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";

/**
 * Writes audit entries. A failed write is logged, never turned into a failed request.
 *
 * Every entry of the audit log goes through here, and none is written while the instance is read-only
 * (docs/limits.md): the row is inserted only if instance_settings does not say read_only at that moment, in the same
 * statement, so no cached state and no other isolate can let one through. When it happened is read from `clock` (the
 * real one by default), never from the database.
 */
export function createD1AuditLog(env: Env, clock: Clock = systemClock): AuditLog {
  return {
    record: async (entry) => {
      try {
        const { db } = database(env);
        await db
          .insertInto("audit_logs")
          .columns([
            "id",
            "workspace_id",
            "project_id",
            "actor_user_id",
            "actor_type",
            "token_id",
            "source",
            "operation_id",
            "action",
            "target_type",
            "target_id",
            "tool_name",
            "outcome",
            "metadata_json",
            "created_at",
          ])
          .expression(
            db
              .selectNoFrom((eb) => [
                eb.val(crypto.randomUUID()).as("id"),
                eb.val(entry.workspaceId).as("workspace_id"),
                eb.val(entry.projectId ?? null).as("project_id"),
                eb.val(entry.actorUserId).as("actor_user_id"),
                eb.val(entry.actorType).as("actor_type"),
                eb.val(entry.tokenId ?? null).as("token_id"),
                eb.val(entry.source).as("source"),
                eb.val(entry.operationId).as("operation_id"),
                eb.val(entry.action).as("action"),
                eb.val(entry.targetType).as("target_type"),
                eb.val(entry.targetId ?? null).as("target_id"),
                eb.val(entry.toolName ?? null).as("tool_name"),
                eb.val(entry.outcome).as("outcome"),
                eb.val(entry.metadata ? JSON.stringify(entry.metadata) : null).as("metadata_json"),
                eb.val(sqlTimestamp(clock.now())).as("created_at"),
              ])
              .where((eb) =>
                eb.not(eb.exists(eb.selectFrom("instance_settings").select("id").where("state", "=", "read_only"))),
              ),
          )
          .execute();
      } catch (error) {
        console.error("audit log write failed", error);
      }
    },
  };
}

/** Reads the audit log, for its page (`listAuditLogsUseCase`). */
export function createAuditLogReaderRepository(env: Env): AuditLogReader {
  return {
    async list(input) {
      let query = database(env)
        .db.selectFrom("audit_logs as a")
        .leftJoin("users as u", "u.id", "a.actor_user_id")
        .select([
          "a.id",
          "a.project_id",
          "a.actor_user_id",
          "u.name as actor_name",
          "a.actor_type",
          "a.token_id",
          "a.source",
          "a.operation_id",
          "a.action",
          "a.target_type",
          "a.target_id",
          "a.tool_name",
          "a.outcome",
          "a.metadata_json",
          "a.created_at",
        ])
        .where("a.workspace_id", "=", input.workspaceId);
      if (input.source) query = query.where("a.source", "=", input.source);
      if (input.before) query = query.where("a.created_at", "<", input.before);
      const rows = await query.orderBy("a.created_at", "desc").orderBy("a.id", "desc").limit(input.limit).execute();
      return (rows as AuditLogRecordRow[]).map(auditLogRecordFromRow);
    },
  };
}

/** The organizations of the projects and invitations an audited route names (`auditedWorkspaceUseCase`). */
export function createAuditScopesRepository(env: Env): AuditScopes {
  return {
    async workspaceOfProject(projectId) {
      const row = await database(env)
        .db.selectFrom("projects")
        .select("workspace_id")
        .where("id", "=", projectId)
        .executeTakeFirst();
      return row?.workspace_id ?? null;
    },
    async workspaceOfInvitation(invitationId) {
      const row = await database(env)
        .db.selectFrom("workspace_invitations")
        .select("workspace_id")
        .where("id", "=", invitationId)
        .executeTakeFirst();
      return row?.workspace_id ?? null;
    },
  };
}
