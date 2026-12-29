-- An organization's own emoji (stamps), as migrations/0049_custom_emojis.sql.
CREATE TABLE IF NOT EXISTS custom_emojis (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  object_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT utc_now_text()
);
CREATE UNIQUE INDEX IF NOT EXISTS custom_emojis_workspace_name_idx ON custom_emojis(workspace_id, name);
ALTER TABLE task_comment_reactions
  ADD COLUMN IF NOT EXISTS custom_emoji_id TEXT REFERENCES custom_emojis(id) ON DELETE CASCADE;
