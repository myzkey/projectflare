import type { AiActivity, AiActivityKind, AiSession, AiSessionState } from "@projectflare/core/domain/ai-activity";
import type {
  AiActivityPublishPorts,
  AiActivityRepository,
  AiActivitySettingsPorts,
  AiActivitySettingsRepository,
} from "@projectflare/core/ports/ai-activity";
import type { Compilable } from "kysely";
import { database, sqlTimestamp } from "../database";
import type { Env } from "../../cloudflare/env";
import { systemClock } from "../../clock";

/** Rows of ai_sessions and ai_activities: the one place that knows their columns. */
type AiSessionRow = {
  id: string;
  project_id: string;
  actor_user_id: string;
  client_session_id: string;
  tool: string;
  title: string | null;
  started_at: string;
  last_seen_at: string;
  reported_state: string;
  last_state_sequence: number | string;
  ended_at: string | null;
  created_at: string;
  updated_at: string;
};
type AiActivityRow = {
  id: string;
  session_id: string;
  client_activity_id: string;
  started_at: string;
  ended_at: string;
  title: string;
  summary: string;
  outcome: string | null;
  kind: string;
  created_at: string;
};

/** A stored time (YYYY-MM-DD HH:MM:SS, UTC) as the domain gives it: ISO 8601, so a resent activity compares equal. */
const instant = (value: string) => new Date(`${value.replace(" ", "T")}Z`).toISOString();

function sessionFromRow(row: AiSessionRow): AiSession {
  return {
    id: row.id,
    projectId: row.project_id,
    actorUserId: row.actor_user_id,
    clientSessionId: row.client_session_id,
    tool: row.tool,
    title: row.title,
    startedAt: instant(row.started_at),
    lastSeenAt: instant(row.last_seen_at),
    reportedState: row.reported_state as AiSessionState,
    lastStateSequence: Number(row.last_state_sequence),
    endedAt: row.ended_at === null ? null : instant(row.ended_at),
    createdAt: instant(row.created_at),
    updatedAt: instant(row.updated_at),
  };
}

function activityFromRow(row: AiActivityRow): AiActivity {
  return {
    id: row.id,
    sessionId: row.session_id,
    clientActivityId: row.client_activity_id,
    startedAt: instant(row.started_at),
    endedAt: instant(row.ended_at),
    title: row.title,
    summary: row.summary,
    outcome: row.outcome,
    kind: row.kind as AiActivityKind,
    createdAt: instant(row.created_at),
  };
}

/** Times as stored (YYYY-MM-DD HH:MM:SS, UTC), as the domain gives them. */
const instantOrNull = (value: string | null) => (value === null ? null : instant(value));

function createAiActivitySettingsRepository(env: Env): AiActivitySettingsRepository {
  return {
    find: async (projectId) => {
      const row = await database(env)
        .db.selectFrom("project_ai_activity_settings")
        .selectAll()
        .where("project_id", "=", projectId)
        .executeTakeFirst();
      return row
        ? {
            projectId: row.project_id,
            enabled: Number(row.enabled) === 1,
            updatedByUserId: row.updated_by_user_id,
            updatedAt: instantOrNull(row.updated_at),
          }
        : null;
    },
    save: async (settings) => {
      const values = {
        enabled: settings.enabled ? 1 : 0,
        updated_by_user_id: settings.updatedByUserId,
        updated_at: sqlTimestamp(settings.updatedAt ?? new Date(0).toISOString()),
      };
      await database(env)
        .db.insertInto("project_ai_activity_settings")
        .values({ project_id: settings.projectId, ...values })
        .onConflict((oc) => oc.column("project_id").doUpdateSet(values))
        .execute();
    },
  };
}

export function createAiActivitySettingsPorts(env: Env): AiActivitySettingsPorts {
  return { clock: systemClock, settings: createAiActivitySettingsRepository(env) };
}

export function createAiActivityPublishPorts(env: Env): AiActivityPublishPorts {
  return {
    ids: { create: () => crypto.randomUUID() },
    clock: systemClock,
    aiActivity: createAiActivityRepository(env),
    settings: createAiActivitySettingsRepository(env),
  };
}

export function createAiActivityRepository(env: Env): AiActivityRepository {
  const sql = () => database(env);
  return {
    findSession: async (key) => {
      const row = await sql()
        .db.selectFrom("ai_sessions")
        .selectAll()
        .where("project_id", "=", key.projectId)
        .where("actor_user_id", "=", key.actorUserId)
        .where("client_session_id", "=", key.clientSessionId)
        .executeTakeFirst();
      return row ? sessionFromRow(row) : null;
    },
    findActivity: async (sessionId, clientActivityId) => {
      const row = await sql()
        .db.selectFrom("ai_activities")
        .selectAll()
        .where("session_id", "=", sessionId)
        .where("client_activity_id", "=", clientActivityId)
        .executeTakeFirst();
      return row ? activityFromRow(row) : null;
    },
    getSession: async (id) => {
      const row = await sql().db.selectFrom("ai_sessions").selectAll().where("id", "=", id).executeTakeFirst();
      return row ? sessionFromRow(row) : null;
    },
    countActivities: async (key) => {
      const row = await sql()
        .db.selectFrom("ai_activities")
        .innerJoin("ai_sessions", "ai_sessions.id", "ai_activities.session_id")
        .select((eb) => eb.fn.countAll().as("count"))
        .where("ai_sessions.project_id", "=", key.projectId)
        .where("ai_sessions.actor_user_id", "=", key.actorUserId)
        .where("ai_sessions.client_session_id", "=", key.clientSessionId)
        .executeTakeFirst();
      return Number(row?.count ?? 0);
    },
    saveReport: async (key, write, activity) => {
      const { db, batch } = sql();
      const queries: Compilable[] = [];
      if (write?.kind === "insert") {
        const session = write.session;
        queries.push(
          db
            .insertInto("ai_sessions")
            .values({
              id: session.id,
              project_id: session.projectId,
              actor_user_id: session.actorUserId,
              client_session_id: session.clientSessionId,
              tool: session.tool,
              title: session.title,
              started_at: sqlTimestamp(session.startedAt),
              last_seen_at: sqlTimestamp(session.lastSeenAt),
              reported_state: session.reportedState,
              last_state_sequence: session.lastStateSequence,
              ended_at: session.endedAt === null ? null : sqlTimestamp(session.endedAt),
              created_at: sqlTimestamp(session.createdAt),
              updated_at: sqlTimestamp(session.updatedAt),
            })
            .onConflict((oc) => oc.columns(["project_id", "actor_user_id", "client_session_id"]).doNothing()),
        );
      } else if (write?.kind === "update") {
        const session = write.session;
        queries.push(
          db
            .updateTable("ai_sessions")
            .set({
              title: session.title,
              last_seen_at: sqlTimestamp(session.lastSeenAt),
              reported_state: session.reportedState,
              last_state_sequence: session.lastStateSequence,
              ended_at: session.endedAt === null ? null : sqlTimestamp(session.endedAt),
              updated_at: sqlTimestamp(session.updatedAt),
            })
            .where("id", "=", session.id)
            .where("last_state_sequence", "=", write.expectedSequence),
        );
      }
      if (activity) {
        // For the session with the key, whichever report stored it: the activity cannot name another's session.
        queries.push(
          db
            .insertInto("ai_activities")
            .columns([
              "id",
              "session_id",
              "client_activity_id",
              "started_at",
              "ended_at",
              "title",
              "summary",
              "outcome",
              "kind",
              "created_at",
            ])
            .expression((eb) =>
              eb
                .selectFrom("ai_sessions")
                .select([
                  eb.val(activity.id).as("id"),
                  "ai_sessions.id as session_id",
                  eb.val(activity.clientActivityId).as("client_activity_id"),
                  eb.val(sqlTimestamp(activity.startedAt)).as("started_at"),
                  eb.val(sqlTimestamp(activity.endedAt)).as("ended_at"),
                  eb.val(activity.title).as("title"),
                  eb.val(activity.summary).as("summary"),
                  eb.val(activity.outcome).as("outcome"),
                  eb.val(activity.kind).as("kind"),
                  eb.val(sqlTimestamp(activity.createdAt)).as("created_at"),
                ])
                .where("project_id", "=", key.projectId)
                .where("actor_user_id", "=", key.actorUserId)
                .where("client_session_id", "=", key.clientSessionId),
            )
            .onConflict((oc) => oc.columns(["session_id", "client_activity_id"]).doNothing()),
        );
      }
      if (!queries.length) return { sessionWritten: false, activityStored: false };
      const results = await batch(queries);
      const changed = (index: number) => Number(results[index]?.numAffectedRows ?? 0) > 0;
      return {
        sessionWritten: write ? changed(0) : false,
        activityStored: activity ? changed(queries.length - 1) : false,
      };
    },
    listSessions: async (projectId, options) => {
      let query = sql().db.selectFrom("ai_sessions").selectAll().where("project_id", "=", projectId);
      if (options.actorUserId) query = query.where("actor_user_id", "=", options.actorUserId);
      if (options.state) query = query.where("reported_state", "=", options.state);
      if (options.tool) query = query.where("tool", "=", options.tool);
      if (options.startedFrom) query = query.where("started_at", ">=", sqlTimestamp(options.startedFrom));
      if (options.startedBefore) query = query.where("started_at", "<", sqlTimestamp(options.startedBefore));
      const before = options.before;
      if (before) {
        const at = sqlTimestamp(before.startedAt);
        query = query.where((eb) =>
          eb.or([eb("started_at", "<", at), eb.and([eb("started_at", "=", at), eb("id", "<", before.id)])]),
        );
      }
      const rows = await query.orderBy("started_at", "desc").orderBy("id", "desc").limit(options.limit).execute();
      return rows.map(sessionFromRow);
    },
    isDeleted: async (key) => {
      const row = await sql()
        .db.selectFrom("ai_session_deletions")
        .select("deleted_at")
        .where("project_id", "=", key.projectId)
        .where("actor_user_id", "=", key.actorUserId)
        .where("client_session_id", "=", key.clientSessionId)
        .executeTakeFirst();
      return Boolean(row);
    },
    deleteSessions: async (target, deletedAt) => {
      const { db, batch } = sql();
      // The sessions the target names, as a subquery: the same rows in each statement of the batch.
      const targeted = () => {
        let query = db.selectFrom("ai_sessions").where("project_id", "=", target.projectId);
        if (target.sessionId) query = query.where("id", "=", target.sessionId);
        if (target.actorUserId) query = query.where("actor_user_id", "=", target.actorUserId);
        return query;
      };
      const at = sqlTimestamp(deletedAt);
      const results = await batch([
        db
          .insertInto("ai_session_deletions")
          .columns(["project_id", "actor_user_id", "client_session_id", "deleted_at"])
          .expression((eb) =>
            targeted().select(["project_id", "actor_user_id", "client_session_id", eb.val(at).as("deleted_at")]),
          )
          .onConflict((oc) =>
            oc.columns(["project_id", "actor_user_id", "client_session_id"]).doUpdateSet({ deleted_at: at }),
          ),
        db.deleteFrom("ai_activities").where("session_id", "in", targeted().select("id")),
        db.deleteFrom("ai_sessions").where("id", "in", targeted().select("id")),
      ]);
      return Number(results[2]?.numAffectedRows ?? 0);
    },
    purgeBefore: async (before, limit) => {
      const { db, batch } = sql();
      const cutoff = sqlTimestamp(before);
      // The last of the oldest `limit` sessions past keeping bounds the batch, so no statement lists ids (D1 takes
      // at most 100 parameters).
      const edge = await db
        .selectFrom("ai_sessions")
        .select(["last_seen_at", "id"])
        .where("last_seen_at", "<", cutoff)
        .orderBy("last_seen_at")
        .orderBy("id")
        .offset(limit - 1)
        .limit(1)
        .executeTakeFirst();
      const expired = () => {
        let query = db.selectFrom("ai_sessions").select("id").where("last_seen_at", "<", cutoff);
        if (edge) {
          query = query.where((eb) =>
            eb.or([
              eb("last_seen_at", "<", edge.last_seen_at),
              eb.and([eb("last_seen_at", "=", edge.last_seen_at), eb("id", "<=", edge.id)]),
            ]),
          );
        }
        return query;
      };
      const keptEdge = await db
        .selectFrom("ai_session_deletions")
        .select("deleted_at")
        .where("deleted_at", "<", cutoff)
        .orderBy("deleted_at")
        .offset(limit - 1)
        .limit(1)
        .executeTakeFirst();
      let kept = db.deleteFrom("ai_session_deletions").where("deleted_at", "<", cutoff);
      if (keptEdge) kept = kept.where("deleted_at", "<=", keptEdge.deleted_at);
      const results = await batch([
        db.deleteFrom("ai_activities").where("session_id", "in", expired()),
        db.deleteFrom("ai_sessions").where("id", "in", expired()),
        kept,
      ]);
      return {
        sessions: Number(results[1]?.numAffectedRows ?? 0),
        deletions: Number(results[2]?.numAffectedRows ?? 0),
      };
    },
    listActivities: async (sessionId, options) => {
      let query = sql().db.selectFrom("ai_activities").selectAll().where("session_id", "=", sessionId);
      const before = options.before;
      if (before) {
        const at = sqlTimestamp(before.endedAt);
        query = query.where((eb) =>
          eb.or([eb("ended_at", "<", at), eb.and([eb("ended_at", "=", at), eb("id", "<", before.id)])]),
        );
      }
      const rows = await query.orderBy("ended_at", "desc").orderBy("id", "desc").limit(options.limit).execute();
      return rows.map(activityFromRow);
    },
  };
}
