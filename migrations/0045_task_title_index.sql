-- A CSV import finds the tasks its rows may duplicate by title from an index, instead of reading every task of the
-- project with the same due date, or every task without one (docs/csv-import.md). The key is the title trimmed of
-- what JavaScript's trim() takes off, with A-Z in lower case: the expression task-import-repository.ts queries,
-- which must stay written exactly alike for the index to be used. Additive only. As
-- migrations-postgres/0037_task_title_index.sql.
CREATE INDEX IF NOT EXISTS tasks_project_title_key_idx ON tasks(
  project_id,
  lower(trim(title, char(32, 9, 10, 11, 12, 13, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288, 65279)))
);
