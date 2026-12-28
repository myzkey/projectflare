-- A task's subtasks found from an index, as migrations/0041_task_parent_index.sql.
CREATE INDEX IF NOT EXISTS tasks_parent_task_id_idx ON tasks(parent_task_id);
