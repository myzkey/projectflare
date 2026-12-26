-- As migrations/0029_instance_identity.sql (docs/adr/0002-instance-provisioning.md).
CREATE TABLE IF NOT EXISTS instance_identity (
  id TEXT PRIMARY KEY CHECK (id = 'instance'),
  instance_id TEXT NOT NULL,
  claimed_at TEXT NOT NULL
);
