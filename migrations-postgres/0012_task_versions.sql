-- Optimistic concurrency for tasks, as migrations/0020_task_versions.sql.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS task_tree_version INTEGER NOT NULL DEFAULT 0;
