-- A category or milestone name is one per project whatever its case (docs/architecture.md, "Names that differ only
-- by case"): core's nameKey (packages/core/src/domain/names.ts: trimmed, lower case) decides which names are the
-- same, and the repositories write it to name_key with every insert and rename. The unique index on
-- (project_id, name_key) only makes that rule hold when two requests make "design" and "Design" at the same time.
-- As migrations/0038_name_keys.sql. Safe on existing rows; nothing is deleted and no task, template or recurrence is re-pointed:
-- 1. name_key is filled only for names of printable ASCII, where lower(btrim(name) COLLATE "C") equals nameKey exactly.
--    Other names (accents, other scripts) keep name_key NULL: SQL's lower() does not fold case as JavaScript's
--    toLowerCase() does, and a wrong key could refuse a name core allows. Such a row gets its key when it is next
--    saved; until then the use cases' own check (which reads every name of the project) still refuses a
--    case-only duplicate of it. NULL keys never conflict with each other.
-- 2. Names that already differ only by case: the oldest (created_at, then id) keeps its name; each later one gets
--    " (2)", " (3)", ... in that order, or " (<id>)" where that numbered name is taken too. Their tasks stay with them.
-- task_categories
ALTER TABLE task_categories ADD COLUMN name_key TEXT;
UPDATE task_categories SET name_key = lower(btrim(name) COLLATE "C") WHERE name ~ '^[ -~]*$';
UPDATE task_categories SET name = name || ' (' || (1 + (SELECT COUNT(*) FROM task_categories older
    WHERE older.project_id = task_categories.project_id AND older.name_key = task_categories.name_key
      AND (older.created_at < task_categories.created_at OR (older.created_at = task_categories.created_at AND older.id < task_categories.id)))) || ')'
  WHERE name_key IS NOT NULL
    AND EXISTS (SELECT 1 FROM task_categories older
    WHERE older.project_id = task_categories.project_id AND older.name_key = task_categories.name_key
      AND (older.created_at < task_categories.created_at OR (older.created_at = task_categories.created_at AND older.id < task_categories.id)))
    AND NOT EXISTS (
      SELECT 1 FROM task_categories other
      WHERE other.project_id = task_categories.project_id
        AND other.name_key = lower(btrim(task_categories.name || ' (' || (1 + (SELECT COUNT(*) FROM task_categories older
    WHERE older.project_id = task_categories.project_id AND older.name_key = task_categories.name_key
      AND (older.created_at < task_categories.created_at OR (older.created_at = task_categories.created_at AND older.id < task_categories.id)))) || ')') COLLATE "C")
    );
UPDATE task_categories SET name = name || ' (' || id || ')'
  WHERE name_key IS NOT NULL AND name_key = lower(btrim(name) COLLATE "C")
    AND EXISTS (SELECT 1 FROM task_categories older
    WHERE older.project_id = task_categories.project_id AND older.name_key = task_categories.name_key
      AND (older.created_at < task_categories.created_at OR (older.created_at = task_categories.created_at AND older.id < task_categories.id)));
UPDATE task_categories SET name_key = lower(btrim(name) COLLATE "C") WHERE name_key IS NOT NULL AND name_key <> lower(btrim(name) COLLATE "C");
CREATE UNIQUE INDEX IF NOT EXISTS task_categories_name_key ON task_categories (project_id, name_key);

-- task_milestones
ALTER TABLE task_milestones ADD COLUMN name_key TEXT;
UPDATE task_milestones SET name_key = lower(btrim(name) COLLATE "C") WHERE name ~ '^[ -~]*$';
UPDATE task_milestones SET name = name || ' (' || (1 + (SELECT COUNT(*) FROM task_milestones older
    WHERE older.project_id = task_milestones.project_id AND older.name_key = task_milestones.name_key
      AND (older.created_at < task_milestones.created_at OR (older.created_at = task_milestones.created_at AND older.id < task_milestones.id)))) || ')'
  WHERE name_key IS NOT NULL
    AND EXISTS (SELECT 1 FROM task_milestones older
    WHERE older.project_id = task_milestones.project_id AND older.name_key = task_milestones.name_key
      AND (older.created_at < task_milestones.created_at OR (older.created_at = task_milestones.created_at AND older.id < task_milestones.id)))
    AND NOT EXISTS (
      SELECT 1 FROM task_milestones other
      WHERE other.project_id = task_milestones.project_id
        AND other.name_key = lower(btrim(task_milestones.name || ' (' || (1 + (SELECT COUNT(*) FROM task_milestones older
    WHERE older.project_id = task_milestones.project_id AND older.name_key = task_milestones.name_key
      AND (older.created_at < task_milestones.created_at OR (older.created_at = task_milestones.created_at AND older.id < task_milestones.id)))) || ')') COLLATE "C")
    );
UPDATE task_milestones SET name = name || ' (' || id || ')'
  WHERE name_key IS NOT NULL AND name_key = lower(btrim(name) COLLATE "C")
    AND EXISTS (SELECT 1 FROM task_milestones older
    WHERE older.project_id = task_milestones.project_id AND older.name_key = task_milestones.name_key
      AND (older.created_at < task_milestones.created_at OR (older.created_at = task_milestones.created_at AND older.id < task_milestones.id)));
UPDATE task_milestones SET name_key = lower(btrim(name) COLLATE "C") WHERE name_key IS NOT NULL AND name_key <> lower(btrim(name) COLLATE "C");
CREATE UNIQUE INDEX IF NOT EXISTS task_milestones_name_key ON task_milestones (project_id, name_key);
