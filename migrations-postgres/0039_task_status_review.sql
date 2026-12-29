-- task_statuses.is_review: a task in this status waits for review, as migrations/0047_task_status_review.sql
-- (statuses the old name guess matched get the flag).
ALTER TABLE task_statuses ADD COLUMN IF NOT EXISTS is_review INTEGER NOT NULL DEFAULT 0;
UPDATE task_statuses SET is_review = 1 WHERE id = 'review' OR lower(name) LIKE '%review%';
