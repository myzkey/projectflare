-- How many automation actions one change has caused, through every cascade (docs/limits.md): one row per change
-- (`change:<root operation>:<task>`) and per operation (`operation:<root operation>`). An action is counted before
-- it runs; once a budget is used up, `stopped_at` is set and no more runs start for that change. Rows older than a
-- week are deleted by the hourly cron.
CREATE TABLE IF NOT EXISTS automation_budgets (
  budget_key TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  used INTEGER NOT NULL DEFAULT 0,
  stopped_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_automation_budgets_created ON automation_budgets (created_at);
