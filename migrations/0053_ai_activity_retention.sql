-- AI Activity's retention and deletion (#98). Old sessions go a few at a time on the hourly cron, oldest report
-- first (ai_sessions_seen_idx); the export reads a project's sessions by id (ai_sessions_project_id_idx). A session
-- someone deleted keeps its key here so a client's retry cannot bring it back; the cron removes these with the
-- sessions (core's domain/ai-activity.ts decides how long). Nothing of the session's content is kept. Additive only.
-- As migrations-postgres/0045_ai_activity_retention.sql.
CREATE INDEX IF NOT EXISTS ai_sessions_seen_idx ON ai_sessions(last_seen_at, id);
CREATE INDEX IF NOT EXISTS ai_sessions_project_id_idx ON ai_sessions(project_id, id);
CREATE TABLE IF NOT EXISTS ai_session_deletions (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  actor_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_session_id TEXT NOT NULL,
  deleted_at TEXT NOT NULL,
  PRIMARY KEY (project_id, actor_user_id, client_session_id)
);
CREATE INDEX IF NOT EXISTS ai_session_deletions_deleted_idx ON ai_session_deletions(deleted_at);
