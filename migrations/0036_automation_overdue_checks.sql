-- Which overdue tasks the hourly cron already handled (docs/limits.md, "Scheduled work"): one row per task, with the
-- due date and the task's updated_at it was sent for. A task is sent to its project's overdue rules again only once
-- its due date or the task changes, or an overdue rule of its project is saved. Not in backups.
CREATE TABLE IF NOT EXISTS automation_overdue_checks (
  task_id TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
  due_on TEXT NOT NULL,
  task_updated_at TEXT NOT NULL,
  checked_at TEXT NOT NULL
);
