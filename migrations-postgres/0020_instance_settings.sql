-- As migrations/0028_instance_settings.sql (docs/limits.md).
CREATE TABLE IF NOT EXISTS instance_settings (
  id TEXT PRIMARY KEY CHECK (id = 'instance'),
  limits_json TEXT NOT NULL DEFAULT '{}',
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'read_only')),
  state_reason TEXT,
  updated_at TEXT NOT NULL DEFAULT utc_now_text()
);
