-- As migrations/0031_instance_restores.sql (docs/backup.md).
CREATE TABLE IF NOT EXISTS instance_restores (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'done')),
  manifest_json TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT
);
