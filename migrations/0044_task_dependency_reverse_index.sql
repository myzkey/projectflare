-- The tasks waiting for a task found from an index: a task's page reads its dependencies on both sides
-- (`listDependenciesAround`) instead of the project's whole task list. The primary key serves the other side
-- (task_id first). Additive only. As migrations-postgres/0036_task_dependency_reverse_index.sql.
CREATE INDEX IF NOT EXISTS task_dependencies_depends_on_idx ON task_dependencies(depends_on_task_id);
