-- The official metadata of the latest release (docs/contracts/release-metadata.v1.schema.json), kept with the check
-- that read it. Additive only.
-- When the release columns and the metadata were read from GitHub. A check that fails keeps them and this time, and
-- sets checked_at and error, so that what was verified before can still be shown with its age.
ALTER TABLE system_release_checks ADD COLUMN IF NOT EXISTS release_checked_at TEXT;
-- ok, missing, unavailable, invalid, unsupported_schema, mismatch or not_stable; null without a release, and for a
-- check made before this column existed.
ALTER TABLE system_release_checks ADD COLUMN IF NOT EXISTS metadata_status TEXT;
-- The metadata document as JSON, only when it was valid for the release's tag and commit.
ALTER TABLE system_release_checks ADD COLUMN IF NOT EXISTS metadata TEXT;
