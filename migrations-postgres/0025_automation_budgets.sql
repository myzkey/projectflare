-- As migrations/0033_automation_budgets.sql (docs/limits.md).
CREATE TABLE IF NOT EXISTS automation_budgets (
  budget_key TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  used INTEGER NOT NULL DEFAULT 0,
  stopped_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_automation_budgets_created ON automation_budgets (created_at);
