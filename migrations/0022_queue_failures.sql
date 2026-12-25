-- Queue messages that failed (issue #53). Additive only.
-- A failing message is retried on its own; each failure is recorded here with its error. A message that used up
-- its retries goes to the dead-letter queue, whose consumer marks it dead here: the queue keeps it only for a
-- while, this row stays to be looked at.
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
