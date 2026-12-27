-- Indexes that let the project export read each page from an index instead of sorting the project's rows on every
-- page (docs/reviews/capacity-2026-12-28.md). Additive only. As migrations-postgres/0032_export_paging_indexes.sql.
-- tasks (project_id, id): a project's tasks in id order (the tasks pages, and the order comments are read in).
-- task_comments (task_id, id): a task's comments in id order (comments are read a task at a time).
-- task_events (project_id, id): a project's events in id order.
CREATE INDEX IF NOT EXISTS tasks_project_id_idx ON tasks(project_id, id);
CREATE INDEX IF NOT EXISTS task_comments_task_id_idx ON task_comments(task_id, id);
CREATE INDEX IF NOT EXISTS task_events_project_id_idx ON task_events(project_id, id);
