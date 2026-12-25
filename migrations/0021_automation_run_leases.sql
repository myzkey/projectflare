-- Automation runs that resume (issue #52). Additive only.
-- lease_expires_at: a running run whose lease ran out (its worker stopped) can be taken again.
-- message_json: the queue message that started the run, so a stalled run can be sent again by the cron.
-- actions_json: the rule's actions as they were when its conditions matched; a retry runs the rest of these
-- without evaluating the conditions again.
ALTER TABLE automation_runs ADD COLUMN lease_expires_at TEXT;
ALTER TABLE automation_runs ADD COLUMN message_json TEXT;
ALTER TABLE automation_runs ADD COLUMN actions_json TEXT;

CREATE INDEX IF NOT EXISTS idx_automation_runs_lease ON automation_runs (status, lease_expires_at);

-- One row per action of a run that finished: a retry skips it.
CREATE TABLE IF NOT EXISTS automation_action_runs (
  run_id TEXT NOT NULL REFERENCES automation_runs(id) ON DELETE CASCADE,
  action_index INTEGER NOT NULL,
  finished_at TEXT NOT NULL,
  PRIMARY KEY (run_id, action_index)
);
