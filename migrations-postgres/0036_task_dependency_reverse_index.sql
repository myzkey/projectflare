-- The tasks waiting for a task found from an index, as migrations/0044_task_dependency_reverse_index.sql.
CREATE INDEX IF NOT EXISTS task_dependencies_depends_on_idx ON task_dependencies(depends_on_task_id);
