-- A restore from a backup (docs/backup.md): started only on an empty instance, resumed by its id, checked against
-- the backup's manifest when it finishes.
CREATE TABLE IF NOT EXISTS instance_restores (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('in_progress', 'done')),
  manifest_json TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT
);
