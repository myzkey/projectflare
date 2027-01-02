import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";

/**
 * Holds back the GET requests to `path` (a pathname) until `release()` is called; the first `skip` go through.
 * The task form must not lose what was typed when the data it starts with comes after it.
 */
async function holdBack(page: Page, path: string, skip = 0) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let seen = 0;
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (route.request().method() === "GET" && seen++ >= skip) await held;
      await route.continue();
    },
  );
  return () => release();
}

test("shows no new task form on the edit page while the project's tasks load", async ({
  page,
  app,
  api,
  project,
  unique,
}) => {
  const task = await api.createTask(project.id, { title: unique("E2E edit after list") });
  const newTitle = unique("E2E edited");
  const release = await holdBack(page, `/api/projects/${project.id}/tasks`);

  await app.gotoProjectPage(project, `tasks/${task.taskKey}/edit`);
  await expect(page.getByRole("status", { name: "Loading" }).getByText("Edit task")).toBeVisible();
  await expect(page.getByLabel("Task title")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add task" })).toHaveCount(0);
  release();

  await expect(page.getByLabel("Task title")).toHaveValue(task.title);
  await expect(page.getByLabel("Status").getByRole("option", { name: "Todo" })).toBeAttached();
  await page.getByLabel("Task title").fill(newTitle);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: newTitle, exact: true })).toBeVisible();
  const saved = await api.get<{ id: string; title: string }>(`/api/tasks/${task.id}`);
  expect(saved.title).toBe(newTitle);
});

test("keeps what was typed when a ?template= comes after the new task form", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Late template") });
  const template = await api.createTemplate(project.id, {
    name: unique("Late"),
    title: "Title from the template",
    description: "From the template",
    priority: "high",
    tags: ["late"],
  });
  const title = unique("E2E typed before template");
  const release = await holdBack(page, `/api/projects/${project.id}/task-templates`);

  await app.gotoProjectPage(project, `tasks/new?template=${template.id}`);
  await expect(page.getByLabel("Status").getByRole("option", { name: "Todo" })).toBeAttached();
  await page.getByLabel("Task title").fill(title);
  release();

  await expect(page.getByRole("combobox", { name: "Template", exact: true })).toHaveValue(template.id);
  await expect(page.getByLabel("Description", { exact: true })).toContainText("From the template");
  await expect(page.getByLabel("Task title")).toHaveValue(title);
  await expect(page.getByLabel("Priority")).toHaveValue("high");
  await expect(page.getByLabel("Tags")).toHaveValue("late");
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();

  const tasks = await api.get<{ title: string; priority: string; description: string; tags: string[] }[]>(
    `/api/projects/${project.id}/tasks`,
  );
  expect(tasks.find((task) => task.title === title)).toMatchObject({ priority: "high", tags: ["late"] });
});

test("keeps what was typed when the task to duplicate comes after the form", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Late copy") });
  const source = await api.createTask(project.id, {
    title: unique("E2E copied"),
    description: "Copied along",
    priority: "urgent",
    tags: ["copied"],
  });
  const title = unique("E2E typed before copy");
  // The task to copy comes in the list and on its own: both wait until the title is typed, or it could land while
  // the title is being filled and be typed into.
  const releaseList = await holdBack(page, `/api/projects/${project.id}/tasks`);
  const releaseSource = await holdBack(page, `/api/tasks/${source.id}`);

  await app.gotoProjectPage(project, `tasks/new?from=${source.id}`);
  await expect(page.getByLabel("Status").getByRole("option", { name: "Todo" })).toBeAttached();
  await page.getByLabel("Task title").fill(title);
  releaseList();
  releaseSource();

  await expect(page.getByLabel("Description", { exact: true })).toContainText("Copied along");
  await expect(page.getByLabel("Task title")).toHaveValue(title);
  await expect(page.getByLabel("Priority")).toHaveValue("urgent");
  await expect(page.getByLabel("Tags")).toHaveValue("copied");
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();

  const copy = await api.get<{ title: string; description: string; priority: string; tags: string[] }[]>(
    `/api/projects/${project.id}/tasks`,
  );
  expect(copy.find((task) => task.title === title)).toMatchObject({ priority: "urgent", tags: ["copied"] });
});

test("selects the ?parent= task once the task list comes after the form", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Late subtask") });
  const parent = await api.createTask(project.id, { title: unique("E2E parent") });
  const title = unique("E2E subtask");
  const release = await holdBack(page, `/api/projects/${project.id}/tasks`);

  await app.gotoProjectPage(project, `tasks/new?parent=${parent.id}`);
  await expect(page.getByLabel("Status").getByRole("option", { name: "Todo" })).toBeAttached();
  await page.getByLabel("Task title").fill(title);
  const parentSelect = page.getByRole("combobox", { name: "Parent task" });
  await expect(parentSelect.getByRole("option", { name: parent.title })).toHaveCount(0);
  release();

  await expect(parentSelect.getByRole("option", { name: parent.title })).toBeAttached();
  await expect(parentSelect).toHaveValue(parent.id);
  await expect(page.getByLabel("Task title")).toHaveValue(title);
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();

  const tasks = await api.get<{ title: string; parentTaskId: string | null }[]>(`/api/projects/${project.id}/tasks`);
  expect(tasks.find((task) => task.title === title)?.parentTaskId).toBe(parent.id);
});

test("opens a task by a key the app has not seen yet", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Late key") });
  const listed = await api.createTask(project.id, { title: unique("E2E listed") });
  await app.openProject(project, "tasks");
  await expect(page.getByText(listed.title, { exact: true }).first()).toBeVisible();

  // Made after the list was loaded, and the list is not read again meanwhile: only its key leads to it.
  const task = await api.createTask(project.id, { title: unique("E2E made later"), description: "Found by key" });
  const release = await holdBack(page, `/api/projects/${project.id}/tasks`);
  await page.evaluate((path) => {
    window.history.pushState(null, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, `/projects/${project.slug}/tasks/${task.taskKey}`);

  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Description" })).toContainText("Found by key");
  await expect(page).toHaveURL(new RegExp(`/tasks/${task.taskKey}$`));
  release();
});
