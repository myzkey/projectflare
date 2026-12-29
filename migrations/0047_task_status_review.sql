-- task_statuses.is_review: a task in this status waits for review (the task list's "Review" filter). Before, the
-- web client guessed it from the status (id "review", or a name containing "review" in any case), which broke for a
-- renamed or translated status. Now the project says so per status, 0 or 1 like is_done and is_archived; core
-- validates the value (no CHECK is added: docs/database.md). Every existing status the old guess matched gets the
-- flag, so the filter shows the same tasks as before. Additive only. As
-- migrations-postgres/0039_task_status_review.sql.
ALTER TABLE task_statuses ADD COLUMN is_review INTEGER NOT NULL DEFAULT 0;
UPDATE task_statuses SET is_review = 1 WHERE id = 'review' OR lower(name) LIKE '%review%';
