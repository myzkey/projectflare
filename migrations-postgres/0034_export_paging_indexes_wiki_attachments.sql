-- The rest of the project export's paging indexes, as migrations/0042_export_paging_indexes_wiki_attachments.sql.
CREATE INDEX IF NOT EXISTS wiki_pages_project_id_idx ON wiki_pages(project_id, id);
CREATE INDEX IF NOT EXISTS attachments_project_id_idx ON attachments(project_id, id);
