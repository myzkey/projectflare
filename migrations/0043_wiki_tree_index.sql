-- The wiki's page list read from an index in the order it is shown, without sorting the project's pages, and
-- without reading the rows (whose bodies sit before revision and position): the index holds every column the list
-- reads (docs/reviews/capacity-2026-12-28.md). Additive only. As migrations-postgres/0035_wiki_tree_index.sql.
CREATE INDEX IF NOT EXISTS wiki_pages_tree_idx
  ON wiki_pages(project_id, position, updated_at DESC, id, parent_page_id, title, revision);
