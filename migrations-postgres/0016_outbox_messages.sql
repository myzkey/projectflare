-- Work that follows a saved task change, as migrations/0024_outbox_messages.sql.
CREATE TABLE IF NOT EXISTS outbox_messages (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  available_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  dispatched_at TEXT,
  processed_at TEXT,
  lease_until TEXT,
  last_error TEXT
);
CREATE INDEX IF NOT EXISTS idx_outbox_messages_pending ON outbox_messages (dispatched_at, available_at);
CREATE INDEX IF NOT EXISTS idx_outbox_messages_processed ON outbox_messages (processed_at);
