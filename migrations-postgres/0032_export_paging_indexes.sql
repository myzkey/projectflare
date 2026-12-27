-- The project export's paging indexes, as migrations/0040_export_paging_indexes.sql.
CREATE INDEX IF NOT EXISTS tasks_project_id_idx ON tasks(project_id, id);
CREATE INDEX IF NOT EXISTS task_comments_task_id_idx ON task_comments(task_id, id);
CREATE INDEX IF NOT EXISTS task_events_project_id_idx ON task_events(project_id, id);
