-- projects.dependency_version: raised by every new dependency between the project's tasks, which is written only if
-- the version is still the one the use case read the project's dependencies at. So two dependencies checked against
-- the same list cannot both be written: no loop (A waits for B and B for A, added at once), and no more than core's
-- maxDependenciesPerProject. The rules stay in core; the column only says whether the list changed. Additive only.
-- As migrations-postgres/0031_dependency_versions.sql.
ALTER TABLE projects ADD COLUMN dependency_version INTEGER NOT NULL DEFAULT 0;
