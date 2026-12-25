-- Webhook de-duplication and ordering, as migrations/0023_webhook_dedupe.sql.
ALTER TABLE webhook_events ADD COLUMN IF NOT EXISTS external_id TEXT;
ALTER TABLE webhook_events ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT '';
ALTER TABLE webhook_events ADD COLUMN IF NOT EXISTS error TEXT;
ALTER TABLE webhook_events ADD COLUMN IF NOT EXISTS task_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS ux_webhook_events_external ON webhook_events (source, scope, external_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_status ON webhook_events (status, created_at);

ALTER TABLE task_comments ADD COLUMN IF NOT EXISTS external_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS ux_task_comments_external ON task_comments (task_id, external_id);

CREATE TABLE IF NOT EXISTS github_issue_links (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  issue_url TEXT NOT NULL,
  task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
  claimed_at TEXT NOT NULL,
  issue_updated_at TEXT,
  pull_request_updated_at TEXT,
  PRIMARY KEY (project_id, issue_url)
);
