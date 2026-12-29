-- An organization's own emoji (stamps): a name unique in the organization and an image in the file bucket
-- (object_key). What a name and an image may be is core's (domain/custom-emoji.ts); the database keeps who owns
-- which and that a name is used once. A reaction with one names it in task_comment_reactions.custom_emoji_id, so
-- deleting the emoji removes its reactions. Additive only. As migrations-postgres/0041_custom_emojis.sql.
CREATE TABLE IF NOT EXISTS custom_emojis (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  object_key TEXT NOT NULL,
  content_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS custom_emojis_workspace_name_idx ON custom_emojis(workspace_id, name);
ALTER TABLE task_comment_reactions ADD COLUMN custom_emoji_id TEXT REFERENCES custom_emojis(id) ON DELETE CASCADE;
