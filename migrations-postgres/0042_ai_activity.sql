-- AI Activity's sessions and activities, as migrations/0050_ai_activity.sql.
CREATE TABLE IF NOT EXISTS ai_sessions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  actor_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_session_id TEXT NOT NULL,
  tool TEXT NOT NULL,
  title TEXT,
  started_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  reported_state TEXT NOT NULL,
  last_state_sequence INTEGER NOT NULL,
  ended_at TEXT,
  created_at TEXT NOT NULL DEFAULT utc_now_text(),
  updated_at TEXT NOT NULL DEFAULT utc_now_text()
);
CREATE UNIQUE INDEX IF NOT EXISTS ai_sessions_client_idx ON ai_sessions(project_id, actor_user_id, client_session_id);
-- A project's sessions, last seen first (the AI Activity page, its state filter reads the same rows).
CREATE INDEX IF NOT EXISTS ai_sessions_project_seen_idx ON ai_sessions(project_id, last_seen_at, id);
CREATE TABLE IF NOT EXISTS ai_activities (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES ai_sessions(id) ON DELETE CASCADE,
  client_activity_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  outcome TEXT,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT utc_now_text()
);
CREATE UNIQUE INDEX IF NOT EXISTS ai_activities_client_idx ON ai_activities(session_id, client_activity_id);
-- A session's activities, the latest ended first.
CREATE INDEX IF NOT EXISTS ai_activities_session_ended_idx ON ai_activities(session_id, ended_at, id);
