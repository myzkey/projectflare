import type { Page } from "@playwright/test";
import { expect, test } from "./support/people";
import { openTask } from "./support/task-detail";

/**
 * A project's viewer (#291), end to end: the project's pages show them its tasks, board, wiki and settings with no
 * control that would change them, a form opened by its address sends them back to what it would change, and what
 * they send anyway is refused.
 */

/** Words of a control that changes the project. "Edit layout" (the overview's, of one's own) and sorting do not. */
const changing = /\b(new|add|create|edit|delete|remove|save|upload|invite|archive|import|move|rename|duplicate)\b/i;
const ownOrReading = /^(Edit layout|Sort by .*)$/;

/** The names of the enabled, visible controls of the page that would change something. */
async function changingControls(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  const names = await page
    .locator("button:visible:enabled, a:visible, input:visible:enabled, select:visible:enabled, [contenteditable=true]")
    .evaluateAll((elements) =>
      elements.map((element) =>
        (element.getAttribute("aria-label") ?? (element as HTMLElement).innerText ?? "").trim().slice(0, 60),
      ),
    );
  return [...new Set(names.filter((name) => changing.test(name) && !ownOrReading.test(name)))];
}

test("a viewer sees the project's pages with no control that changes them", async ({
  page,
  app,
  api,
  people,
  unique,
}) => {
  test.setTimeout(120_000);
  const viewer = await people.create();
  const editor = await people.create();
  const project = await api.createProject({ name: unique("E2E viewer") });
  await api.addMember(project.id, viewer.email, "viewer");
  await api.addMember(project.id, editor.email, "editor");
  const task = await api.createTask(project.id, { title: unique("E2E viewed"), description: "Read me" });
  const text = unique("E2E comment seen");
  const comment = await api.post<{ id: string }>(`/api/tasks/${task.id}/comments`, { body: text });
  const reacted = await editor.request.put(`/api/tasks/${task.id}/comments/${comment.id}/reactions/rocket`);
  expect(reacted.ok(), await reacted.text()).toBe(true);
  const wiki = await api.createWikiPage(project.id, {
    title: unique("E2E wiki seen"),
    slug: unique("e2e-wiki").replace(" ", "-"),
    bodyMarkdown: "Read this page",
  });

  // The check finds what an editor has: you, the project's admin, see them.
  await app.gotoProjectPage(project, "tasks");
  await expect(page.getByRole("link", { name: task.title })).toBeVisible();
  expect(await changingControls(page)).not.toEqual([]);

  await viewer.actAs(page);
  const pages = [
    "",
    "tasks",
    "board",
    "calendar",
    "gantt",
    "report",
    `tasks/${task.taskKey}`,
    "wiki",
    `wiki?wiki=${wiki.id}`,
    "wiki?mode=new",
    `wiki?wiki=${wiki.id}&mode=edit`,
    "settings",
    ...["members", "statuses", "milestones", "categories", "templates", "recurrences", "integrations"].map(
      (tab) => `settings?tab=${tab}`,
    ),
  ];
  const found: Record<string, string[]> = {};
  for (const path of pages) {
    await app.gotoProjectPage(project, path);
    const controls = await changingControls(page);
    if (controls.length) found[path] = controls;
  }
  expect(found).toEqual({});

  // The task: read, with its comment and the reaction to it, but nothing to write or react with.
  await openTask(page, app, project, task);
  await expect(page.getByRole("region", { name: "Description" })).toContainText("Read me");
  const card = page.getByRole("region", { name: "Activity" }).getByRole("article").filter({ hasText: text });
  await expect(card.getByRole("group", { name: "Reactions" })).toContainText(`${editor.name} reacted with 🚀 (1)`);
  await expect(card.getByRole("button", { name: "Add reaction" })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Write a comment" })).toHaveCount(0);
  await page.getByRole("button", { name: "More actions" }).click();
  await expect(page.getByRole("menuitem")).not.toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: changing })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // A wiki page is read, and the wiki's forms opened by their addresses show the page instead.
  await app.gotoProjectPage(project, `wiki?wiki=${wiki.id}&mode=edit`);
  await expect(page.getByText("Read this page")).toBeVisible();
  await expect(page.getByLabel("Page title")).toHaveCount(0);

  // A task's forms opened by their addresses go to the task, and to the task list.
  await app.gotoProjectPage(project, `tasks/${task.taskKey}/edit`);
  await expect(page).toHaveURL(new RegExp(`/tasks/${task.taskKey}$`));
  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
  await expect(page.getByLabel("Task title")).toHaveCount(0);
  await app.gotoProjectPage(project, "tasks/new");
  await expect(page).toHaveURL(new RegExp(`/projects/${project.slug}/tasks$`));
  await expect(page.getByRole("link", { name: task.title })).toBeVisible();
  await expect(page.getByLabel("Task title")).toHaveCount(0);
});

test("what a viewer sends to change the project is refused, and nothing changes", async ({ api, people, unique }) => {
  const viewer = await people.create();
  const project = await api.createProject({ name: unique("E2E viewer refused") });
  await api.addMember(project.id, viewer.email, "viewer");
  const task = await api.createTask(project.id, { title: unique("E2E kept") });
  const comment = await api.post<{ id: string }>(`/api/tasks/${task.id}/comments`, { body: unique("E2E kept") });
  const wiki = await api.createWikiPage(project.id, {
    title: unique("E2E wiki kept"),
    slug: unique("e2e-wiki").replace(" ", "-"),
  });

  // Reading is theirs.
  expect((await viewer.request.get(`/api/tasks/${task.id}`)).status()).toBe(200);
  const attempts: [string, string, unknown?][] = [
    ["POST", `/api/projects/${project.id}/tasks`, { title: "By a viewer" }],
    ["PATCH", `/api/tasks/${task.id}`, { title: "Changed by a viewer" }],
    ["POST", `/api/tasks/${task.id}/comments`, { body: "Written by a viewer" }],
    ["PUT", `/api/tasks/${task.id}/comments/${comment.id}/reactions/rocket`],
    ["POST", `/api/projects/${project.id}/wiki`, { title: "By a viewer", slug: "by-a-viewer" }],
    ["PATCH", `/api/wiki/${wiki.id}`, { title: "Changed by a viewer" }],
    ["PATCH", `/api/projects/${project.id}`, { name: "Renamed by a viewer" }],
    ["POST", `/api/projects/${project.id}/statuses`, { name: "By a viewer", category: "todo" }],
  ];
  const statuses: Record<string, number> = {};
  for (const [method, path, data] of attempts) {
    const response = await viewer.request.fetch(path, { method, data });
    statuses[`${method} ${path}`] = response.status();
  }
  expect(statuses).toEqual(Object.fromEntries(attempts.map(([method, path]) => [`${method} ${path}`, 403])));

  // Nothing changed.
  const kept = await api.get<{ title: string }>(`/api/tasks/${task.id}`);
  expect(kept.title).toBe(task.title);
  const tasks = await api.get<{ title: string }[]>(`/api/projects/${project.id}/tasks`);
  expect(tasks.map((item) => item.title)).toEqual([task.title]);
  const comments = await api.get<{ body: string; reactions?: unknown[] }[]>(`/api/tasks/${task.id}/comments`);
  expect(comments).toHaveLength(1);
  expect(comments[0]?.reactions ?? []).toEqual([]);
});
