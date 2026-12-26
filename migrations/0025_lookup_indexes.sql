-- Indexes for lookups that read whole tables today (issue #59). Additive only.
-- tasks.github_issue_url: GitHub issue, comment and pull request events find their task by it.
-- task_comments (task_id, created_at, id): a task's comments, newest first, a page at a time.
CREATE INDEX IF NOT EXISTS tasks_github_issue_url_idx ON tasks(github_issue_url);
CREATE INDEX IF NOT EXISTS task_comments_task_created_idx ON task_comments(task_id, created_at, id);
