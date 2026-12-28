-- The project's task changes, numbered, as migrations/0046_task_change_seq.sql.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS task_change_seq INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS task_reset_seq INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS change_seq INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS tasks_project_change_seq_idx ON tasks (project_id, change_seq);
