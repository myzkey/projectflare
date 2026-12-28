-- The project's task changes, numbered, so a client that holds the task list reads only what changed since
-- (GET /api/projects/:projectId/tasks?changedSince=, docs/limits.md). Every write of a task raises
-- projects.task_change_seq in the same batch (transaction) and gives the task the raised value in tasks.change_seq;
-- the delta is the tasks above the client's cursor, found from tasks_project_change_seq_idx. A clock time could not
-- say this: two writes can carry the same time, and one can commit after a later time was read. The counter is
-- raised under the project's row (one D1 batch at a time; a row lock on PostgreSQL), so its values commit in order.
-- projects.task_reset_seq: a change the delta cannot describe (the project's key, which every task's key is made
-- from) sets it to the raised value, and a cursor below it gets a full read. Existing tasks keep 0, which a full read
-- covers. No business rule: core decides what a cursor may read. Additive only. As
-- migrations-postgres/0038_task_change_seq.sql.
ALTER TABLE projects ADD COLUMN task_change_seq INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN task_reset_seq INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN change_seq INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS tasks_project_change_seq_idx ON tasks(project_id, change_seq);
