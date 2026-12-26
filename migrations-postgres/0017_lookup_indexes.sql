-- Indexes for lookups, as migrations/0025_lookup_indexes.sql.
CREATE INDEX IF NOT EXISTS tasks_github_issue_url_idx ON tasks(github_issue_url);
CREATE INDEX IF NOT EXISTS task_comments_task_created_idx ON task_comments(task_id, created_at, id);
