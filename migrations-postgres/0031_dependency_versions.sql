-- The project's dependency version, as migrations/0039_dependency_versions.sql.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS dependency_version INTEGER NOT NULL DEFAULT 0;
