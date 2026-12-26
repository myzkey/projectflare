-- Limits and the read-only state of an instance (docs/limits.md), set by its operator. No row: no limits, active.
CREATE TABLE IF NOT EXISTS instance_settings (
  id TEXT PRIMARY KEY CHECK (id = 'instance'),
  limits_json TEXT NOT NULL DEFAULT '{}',
  state TEXT NOT NULL DEFAULT 'active' CHECK (state IN ('active', 'read_only')),
  state_reason TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
