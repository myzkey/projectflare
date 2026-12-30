-- AI Activity's session list (#95) pages by start, which never changes once stored, so pages stay stable while
-- sessions report.
CREATE INDEX IF NOT EXISTS ai_sessions_project_started_idx ON ai_sessions(project_id, started_at, id);
