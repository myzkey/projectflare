-- As migrations/0030_instance_operation_lock.sql (docs/updates.md).
CREATE TABLE IF NOT EXISTS instance_operation_lock (
  id TEXT PRIMARY KEY CHECK (id = 'lock'),
  operation_id TEXT NOT NULL,
  command TEXT NOT NULL,
  started_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
