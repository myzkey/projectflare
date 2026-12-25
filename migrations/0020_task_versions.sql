-- Optimistic concurrency for tasks (issue #49). Additive only.
-- tasks.version: raised by every update, which only applies to the version it read.
-- projects.task_tree_version: raised by every change to the task tree (a new child, a new parent), so two such
-- changes checked against the same tree cannot both be written (no cycle, no nesting past the limit).
ALTER TABLE tasks ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
ALTER TABLE projects ADD COLUMN task_tree_version INTEGER NOT NULL DEFAULT 0;
