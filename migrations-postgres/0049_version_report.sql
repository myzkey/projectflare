-- The opt-in version report of a self-hosted installation (docs/operations.md, "Version report";
-- docs/contracts/instance-ping.v1.schema.json): one row, written only when an admin of the installation chooses.
-- Without the row nobody chose yet, which is "off": an installation that existed before this migration stays off.
-- Additive only.
CREATE TABLE IF NOT EXISTS instance_version_report (
  id TEXT PRIMARY KEY,
  -- "on" or "off": the admin's last choice.
  choice TEXT NOT NULL,
  decided_at TEXT NOT NULL,
  -- A random UUID (version 4) made for the report after the first "on", derived from nothing. Kept when the report
  -- is switched off, so that switching it on again does not count the installation twice.
  instance_id TEXT,
  instance_id_created_at TEXT,
  -- When the next report is due; null while the choice is "off". Also the claim of the run that sends it.
  next_send_at TEXT,
  last_attempt_at TEXT,
  -- sent, rejected, redirected, rate_limited, unavailable or unreachable.
  last_result TEXT,
  last_sent_at TEXT,
  -- Attempts that failed in a row, for the wait before the next one.
  failures INTEGER NOT NULL DEFAULT 0
);
