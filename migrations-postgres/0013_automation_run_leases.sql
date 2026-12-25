-- Automation runs that resume, as migrations/0021_automation_run_leases.sql.
ALTER TABLE automation_runs ADD COLUMN IF NOT EXISTS lease_expires_at TEXT;
ALTER TABLE automation_runs ADD COLUMN IF NOT EXISTS message_json TEXT;
ALTER TABLE automation_runs ADD COLUMN IF NOT EXISTS actions_json TEXT;

CREATE INDEX IF NOT EXISTS idx_automation_runs_lease ON automation_runs (status, lease_expires_at);

CREATE TABLE IF NOT EXISTS automation_action_runs (
  run_id TEXT NOT NULL REFERENCES automation_runs(id) ON DELETE CASCADE,
  action_index INTEGER NOT NULL,
  finished_at TEXT NOT NULL,
  PRIMARY KEY (run_id, action_index)
);
