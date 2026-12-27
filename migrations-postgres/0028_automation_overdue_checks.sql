-- As migrations/0036_automation_overdue_checks.sql (docs/limits.md).
CREATE TABLE IF NOT EXISTS automation_overdue_checks (
  task_id TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
  due_on TEXT NOT NULL,
  task_updated_at TEXT NOT NULL,
  checked_at TEXT NOT NULL
);
