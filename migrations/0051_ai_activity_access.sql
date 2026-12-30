-- AI Activity's access (#94): a token's purpose, and each project's choice to share AI Activity. A `general` token
-- is every token so far, unchanged; an `ai_activity` token only reports AI Activity (core's domain/api-token.ts and
-- access policy decide what each may do). A project without a row does not share. Additive only. As
-- migrations-postgres/0043_ai_activity_access.sql.
ALTER TABLE api_tokens ADD COLUMN purpose TEXT NOT NULL DEFAULT 'general';
CREATE TABLE IF NOT EXISTS project_ai_activity_settings (
  project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0,
  updated_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
