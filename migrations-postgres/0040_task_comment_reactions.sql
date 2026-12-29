-- Reactions on task comments, as migrations/0048_task_comment_reactions.sql: who reacted to which comment with what.
CREATE TABLE IF NOT EXISTS task_comment_reactions (
  comment_id TEXT NOT NULL REFERENCES task_comments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT utc_now_text(),
  PRIMARY KEY (comment_id, user_id, content)
);
