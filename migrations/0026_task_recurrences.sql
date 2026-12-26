-- Recurring tasks (issue #74, design: docs/recurring-tasks.md). Additive only.
-- A recurrence makes a task from a template on each occurrence of its rule; a run row per occurrence, unique by
-- (recurrence_id, occurrence_date), makes sure an occurrence is handled once. Times are UTC text, as elsewhere;
-- occurrence_date and starts_on/ends_on are local dates (YYYY-MM-DD) in the recurrence's time zone.
CREATE TABLE IF NOT EXISTS task_recurrences (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  template_id TEXT REFERENCES task_templates(id) ON DELETE SET NULL,
  assignee_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  milestone_id TEXT REFERENCES task_milestones(id) ON DELETE SET NULL,
  rule_json TEXT NOT NULL,
  timezone TEXT NOT NULL,
  starts_on TEXT NOT NULL,
  ends_on TEXT,
  due_offset_days INTEGER NOT NULL DEFAULT 0,
  start_on_occurrence INTEGER NOT NULL DEFAULT 1,
  skip_if_open INTEGER NOT NULL DEFAULT 0,
  next_run_at TEXT,
  paused_at TEXT,
  paused_reason TEXT,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_task_recurrences_project ON task_recurrences (project_id, created_at);
CREATE INDEX IF NOT EXISTS idx_task_recurrences_due ON task_recurrences (next_run_at) WHERE paused_at IS NULL;

CREATE TABLE IF NOT EXISTS task_recurrence_runs (
  id TEXT PRIMARY KEY,
  recurrence_id TEXT NOT NULL REFERENCES task_recurrences(id) ON DELETE CASCADE,
  occurrence_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'created', 'skipped', 'missed', 'failed')),
  task_id TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  attempts INTEGER NOT NULL DEFAULT 1,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (recurrence_id, occurrence_date)
);

CREATE INDEX IF NOT EXISTS idx_task_recurrence_runs_recent ON task_recurrence_runs (recurrence_id, occurrence_date);
CREATE INDEX IF NOT EXISTS idx_task_recurrence_runs_task ON task_recurrence_runs (task_id);
