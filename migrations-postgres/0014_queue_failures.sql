-- Queue messages that failed, as migrations/0022_queue_failures.sql.
CREATE TABLE IF NOT EXISTS queue_failures (
  message_id TEXT PRIMARY KEY,
  queue TEXT NOT NULL,
  message_type TEXT,
  target_id TEXT,
  body_json TEXT NOT NULL,
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_failed_at TEXT,
  dead_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_queue_failures_dead ON queue_failures (dead_at);
