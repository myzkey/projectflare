-- One provisioning or update run at a time per instance (docs/updates.md, "Updates from a control plane"). The
-- script also creates it before migrating, since it is needed before any migration runs.
CREATE TABLE IF NOT EXISTS instance_operation_lock (
  id TEXT PRIMARY KEY CHECK (id = 'lock'),
  operation_id TEXT NOT NULL,
  command TEXT NOT NULL,
  started_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
