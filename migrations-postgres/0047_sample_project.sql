-- The sample project of a fresh installation, as D1's migrations leave it (migrations/0001_initial.sql and what the
-- later ones did to its rows: the key, the task numbers, name_key, the review status), so the first owner's
-- walk-through (docs/onboarding.md) is the same on both databases. With it: the starting name "ProjectFlare Demo" and
-- the sample plugin.
--
-- Only for an installation nobody has set up: the organization has no member yet (the test of 0006_onboarding.sql)
-- and no sample project. An organization already in use gets nothing. Additive only: every insert leaves a row that
-- is already there alone, and nothing is deleted.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM workspaces WHERE id = 'ws_demo')
    OR EXISTS (SELECT 1 FROM workspace_members WHERE workspace_id = 'ws_demo')
    OR EXISTS (SELECT 1 FROM projects WHERE id = 'prj_launch') THEN
    RETURN;
  END IF;

  INSERT INTO projects (id, workspace_id, name, description, status, starts_on, due_on, github_repository_url, slug, "key", last_task_number)
  VALUES (
    'prj_launch', 'ws_demo', 'Cloudflare Native MVP',
    'A first usable slice: tasks, gantt, wiki, webhooks, and Access-backed users.',
    'active', '2026-06-01', '2026-07-15', 'https://github.com/example/projectflare', 'prj-launch', 'PRJL', 4
  )
  ON CONFLICT DO NOTHING;
  -- Its slug or key is taken: no sample project, and nothing that would belong to it.
  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE workspaces SET name = 'ProjectFlare Demo' WHERE id = 'ws_demo' AND name = 'ProjectFlare';

  INSERT INTO installed_plugins (workspace_id, plugin_id, version, enabled, capabilities_json, settings_json)
  VALUES ('ws_demo', 'projectflare-demo-plugin', '0.1.0', 1, '["routes:register","hooks.lifecycle:register","storage:kv"]', '{"mode":"demo"}')
  ON CONFLICT DO NOTHING;

  -- The people the sample tasks are assigned to. They are not members of the organization.
  INSERT INTO users (id, email, name)
  VALUES
    ('usr_pm', 'pm@projectflare.local', 'Project Manager'),
    ('usr_engineer', 'engineer@projectflare.local', 'Platform Engineer')
  ON CONFLICT DO NOTHING;

  INSERT INTO task_categories (id, project_id, name, name_key, color)
  VALUES
    ('cat_platform', 'prj_launch', 'Platform', 'platform', '#2563eb'),
    ('cat_product', 'prj_launch', 'Product', 'product', '#16a34a'),
    ('cat_integrations', 'prj_launch', 'Integrations', 'integrations', '#9333ea')
  ON CONFLICT DO NOTHING;

  INSERT INTO task_milestones (id, project_id, name, name_key, due_on)
  VALUES
    ('ms_mvp', 'prj_launch', 'MVP', 'mvp', '2026-07-15'),
    ('ms_integrations', 'prj_launch', 'Integrations', 'integrations', '2026-07-01')
  ON CONFLICT DO NOTHING;

  INSERT INTO task_statuses (id, project_id, name, color, position, is_done, is_archived, is_review)
  VALUES
    ('todo', 'prj_launch', 'Todo', '#64748b', 1, 0, 0, 0),
    ('in_progress', 'prj_launch', 'In Progress', '#2563eb', 2, 0, 0, 0),
    ('review', 'prj_launch', 'Review', '#d97706', 3, 0, 0, 1),
    ('done', 'prj_launch', 'Done', '#16a34a', 4, 1, 0, 0),
    ('archived', 'prj_launch', 'Archived', '#6b7280', 5, 0, 1, 0)
  ON CONFLICT DO NOTHING;

  -- As on D1 after its migrations: numbered in id order, no parent task, no dependency and no comment (D1's second
  -- migration rebuilt the tasks table). An assignee, category or milestone that could not be made is left empty.
  INSERT INTO tasks (
    id, project_id, title, description, status, priority, assignee_user_id, category_id,
    milestone_id, starts_on, due_on, progress, tags_json, source, completed_at, number
  )
  SELECT
    sample.id, 'prj_launch', sample.title, sample.description, sample.status, sample.priority,
    (SELECT id FROM users WHERE id = sample.assignee),
    (SELECT id FROM task_categories WHERE id = sample.category AND project_id = 'prj_launch'),
    (SELECT id FROM task_milestones WHERE id = sample.milestone AND project_id = 'prj_launch'),
    sample.starts_on, sample.due_on, sample.progress, sample.tags_json, 'seed',
    CASE WHEN sample.status = 'done' THEN utc_now_text() END, sample.number
  FROM (
    VALUES
      ('tsk_schema', 'Design D1 schema', 'Model users, workspaces, projects, tasks, comments, wiki, webhook logs, and integration records.', 'done', 'high', 'usr_engineer', 'cat_platform', 'ms_mvp', '2026-06-01', '2026-06-05', 100, '["schema","cloudflare"]', 2),
      ('tsk_ui', 'Build project command center', 'Create a dense, scan-friendly UI for tasks, schedule, wiki, and integration status.', 'in_progress', 'high', 'usr_pm', 'cat_product', 'ms_mvp', '2026-06-04', '2026-06-20', 55, '["ui","react"]', 3),
      ('tsk_webhooks', 'Accept generic webhook tasks', 'Receive simple JSON payloads and turn them into triage tasks.', 'todo', 'medium', 'usr_engineer', 'cat_integrations', 'ms_integrations', '2026-06-18', '2026-06-28', 10, '["webhook","automation"]', 4),
      ('tsk_mcp', 'Sketch MCP tool surface', 'Define first read and create operations for AI agents.', 'todo', 'medium', NULL, NULL, NULL, '2026-06-25', '2026-07-10', 0, '[]', 1)
  ) AS sample (id, title, description, status, priority, assignee, category, milestone, starts_on, due_on, progress, tags_json, number)
  ON CONFLICT DO NOTHING;

  -- The body is D1's, character for character: its first migration wrote the line breaks as a backslash and an "n".
  INSERT INTO wiki_pages (id, project_id, title, slug, body_markdown)
  VALUES (
    'wiki_overview', 'prj_launch', 'MVP Scope', 'mvp-scope',
    '# MVP Scope\n\nProjectFlare starts as a Cloudflare-only project OS: task board, gantt timeline, markdown wiki, GitHub/webhook ingestion, and an MCP-friendly API surface.'
  )
  ON CONFLICT DO NOTHING;

  INSERT INTO wiki_revisions (id, wiki_page_id, body_markdown, revision_number)
  SELECT
    'wiki_revision_initial_scope', 'wiki_overview',
    '# MVP Scope

ProjectFlare starts as a Cloudflare-only project OS: task board, gantt timeline, markdown wiki, GitHub/webhook ingestion, and an MCP-friendly API surface.',
    1
  WHERE EXISTS (SELECT 1 FROM wiki_pages WHERE id = 'wiki_overview' AND project_id = 'prj_launch')
  ON CONFLICT DO NOTHING;

  INSERT INTO github_integrations (id, workspace_id)
  VALUES ('github_integration_demo', 'ws_demo')
  ON CONFLICT DO NOTHING;

  INSERT INTO github_repositories (id, github_integration_id, project_id, owner, name, repository_url)
  SELECT 'github_repo_demo', 'github_integration_demo', 'prj_launch', 'example', 'projectflare', 'https://github.com/example/projectflare'
  WHERE EXISTS (SELECT 1 FROM github_integrations WHERE id = 'github_integration_demo')
  ON CONFLICT DO NOTHING;

  INSERT INTO notifications (id, project_id, title, body, source)
  VALUES (
    'notification_phase4_ready', 'prj_launch', 'Phase 4 notification center ready',
    'Generic webhook intake, API tokens, and notification channels are now available.', 'seed'
  )
  ON CONFLICT DO NOTHING;
END
$$;
