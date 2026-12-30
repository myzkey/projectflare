-- A token's purpose and each project's AI Activity sharing, as migrations/0051_ai_activity_access.sql.
ALTER TABLE api_tokens ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'general';
CREATE TABLE IF NOT EXISTS project_ai_activity_settings (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0,
  updated_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT utc_now_text()
);
