-- Reactions on task comments: one row per comment, user and reaction (`content`, one of core's fixed set,
-- domain/comment-reaction.ts; the database only keeps who reacted to what). A comment's or user's removal removes
-- its reactions. Additive only. As migrations-postgres/0040_task_comment_reactions.sql.
CREATE TABLE IF NOT EXISTS task_comment_reactions (
  comment_id TEXT NOT NULL REFERENCES task_comments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (comment_id, user_id, content)
);
