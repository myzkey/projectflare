-- As migrations/0027_managed_identities.sql (docs/adr/0001-managed-mode-authentication.md).
CREATE TABLE IF NOT EXISTS user_identities (
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT utc_now_text(),
  PRIMARY KEY (issuer, subject)
);

-- One identity per issuer for a user: linking never moves or adds a second one silently.
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_identities_user_issuer ON user_identities(user_id, issuer);

-- A single row: inserted only if absent, so concurrent or repeated provisioning agrees on one owner.
CREATE TABLE IF NOT EXISTS system_provisioning (
  id TEXT PRIMARY KEY CHECK (id = 'initial'),
  instance_id TEXT NOT NULL,
  owner_issuer TEXT NOT NULL,
  owner_subject TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  provisioned_at TEXT NOT NULL DEFAULT utc_now_text()
);
