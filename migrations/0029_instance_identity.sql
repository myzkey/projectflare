-- Which instance a database belongs to (docs/adr/0002-instance-provisioning.md): claimed once by the provisioning
-- script before it migrates or deploys anything, so a run for another instance never touches this one.
CREATE TABLE IF NOT EXISTS instance_identity (
  id TEXT PRIMARY KEY CHECK (id = 'instance'),
  instance_id TEXT NOT NULL,
  claimed_at TEXT NOT NULL
);
