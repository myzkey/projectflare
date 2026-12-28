-- A CSV import finds the tasks its rows may duplicate by title from an index, as migrations/0045_task_title_index.sql
-- (the expression task-import-repository.ts queries).
CREATE INDEX IF NOT EXISTS tasks_project_title_key_idx ON tasks (
  project_id,
  (lower(btrim(title, chr(32) || chr(9) || chr(10) || chr(11) || chr(12) || chr(13) || chr(160) || chr(5760) || chr(8192) || chr(8193) || chr(8194) || chr(8195) || chr(8196) || chr(8197) || chr(8198) || chr(8199) || chr(8200) || chr(8201) || chr(8202) || chr(8232) || chr(8233) || chr(8239) || chr(8287) || chr(12288) || chr(65279)) COLLATE "C"))
);
