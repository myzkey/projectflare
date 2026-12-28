-- The wiki's page list read from an index in its order, as migrations/0043_wiki_tree_index.sql (the columns the list
-- reads included, for an index-only scan).
CREATE INDEX IF NOT EXISTS wiki_pages_tree_idx
  ON wiki_pages (project_id, position, updated_at DESC, id) INCLUDE (parent_page_id, title, revision);
