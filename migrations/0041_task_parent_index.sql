-- A task's subtasks found from an index: checking a move in the task tree walks down from the moved task instead of
-- reading the project's whole task list (docs/reviews/capacity-2026-12-28.md). Additive only. As
-- migrations-postgres/0033_task_parent_index.sql.
CREATE INDEX IF NOT EXISTS tasks_parent_task_id_idx ON tasks(parent_task_id);
