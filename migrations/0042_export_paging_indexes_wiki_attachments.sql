-- The rest of the project export's paging indexes (after migrations/0040_export_paging_indexes.sql): each page of
-- wiki pages, wiki revisions and attachments reads about its own rows instead of sorting all of the project's.
-- Additive only. As migrations-postgres/0034_export_paging_indexes_wiki_attachments.sql.
-- wiki_pages (project_id, id): a project's wiki pages in id order (the pages, and the order revisions are read in:
--   a page at a time, each page's through idx_wiki_revisions_page_number, at most 50 kept a page, sorted by id).
-- attachments (project_id, id): a project's attachments in id order.
CREATE INDEX IF NOT EXISTS wiki_pages_project_id_idx ON wiki_pages(project_id, id);
CREATE INDEX IF NOT EXISTS attachments_project_id_idx ON attachments(project_id, id);
