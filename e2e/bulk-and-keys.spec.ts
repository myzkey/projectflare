import { expect, test } from "./support/fixtures";

test("changes the status and assignee of several tasks at once from the list", async ({ page, app, api, unique }) => {
  // A project of its own: the list shows only this test's tasks.
  const project = await api.createProject({ name: unique("E2E bulk") });
  const first = await api.createTask(project.id, { title: unique("E2E bulk one") });
  const second = await api.createTask(project.id, { title: unique("E2E bulk two") });
  const untouched = await api.createTask(project.id, { title: unique("E2E bulk left alone") });
  const row = (title: string) => page.getByRole("row").filter({ hasText: title });
  await app.openProject(project, "tasks");

  await page.getByRole("checkbox", { name: `Select “${first.title}”` }).check();
  await page.getByRole("checkbox", { name: `Select “${second.title}”` }).check();
  const bar = page.getByRole("region", { name: "Change the selected tasks" });
  await expect(bar).toContainText("2 selected");

  await bar.getByRole("combobox", { name: "Status" }).selectOption({ label: "Review" });
  await app.expectToast("Updated 2 tasks");
  await bar.getByRole("combobox", { name: "Assignee" }).selectOption({ label: "local" });
  await expect(row(first.title)).toContainText("local");
  await bar.getByRole("button", { name: "Clear the selection" }).click();
  await expect(bar).toBeHidden();

  // Saved for the tasks picked, and only for them.
  await page.reload();
  for (const task of [first, second]) {
    await expect(row(task.title).getByRole("cell", { name: "Review", exact: true })).toBeVisible();
    await expect(row(task.title)).toContainText("local");
  }
  await expect(row(untouched.title).getByRole("cell", { name: "Todo", exact: true })).toBeVisible();
  await expect(row(untouched.title)).not.toContainText("local");
  const saved = await api.get<{ id: string; status: string; assigneeUserId: string | null }[]>(
    `/api/projects/${project.id}/tasks`,
  );
  const byId = new Map(saved.map((task) => [task.id, task]));
  expect(byId.get(first.id)).toMatchObject({ status: "review", assigneeUserId: expect.any(String) });
  expect(byId.get(second.id)).toMatchObject({ status: "review", assigneeUserId: expect.any(String) });
  expect(byId.get(untouched.id)).toMatchObject({ status: "todo", assigneeUserId: null });
});

test("opens a task from a link with its key, in any case", async ({ page, api, project, unique }) => {
  const task = await api.createTask(project.id, { title: unique("E2E by key") });

  // A fresh load of the link, as when it is pasted elsewhere.
  await page.goto(`/projects/${project.slug}/tasks/${task.taskKey.toLowerCase()}`);
  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
  await expect(page.getByRole("main")).toContainText(task.taskKey);

  // An old link with the task's id opens it too.
  await page.goto(`/projects/${project.slug}/tasks/${task.id}`);
  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();

  // A key no task has says so.
  await page.goto(`/projects/${project.slug}/tasks/${project.key}-999999`);
  await expect(page.getByText("This task was not found in the current project.")).toBeVisible();
});

test("finds a task in the command palette and opens it", async ({ page, app, api, project, unique }) => {
  const task = await api.createTask(project.id, { title: unique("E2E palette") });
  await app.openProject(project);

  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Search or jump to" });
  await palette.getByRole("combobox", { name: "Search or jump to" }).fill(task.title);
  const option = palette.getByRole("option", { name: new RegExp(task.title) });
  await expect(option).toContainText(task.taskKey);
  await option.click();

  await expect(palette).toBeHidden();
  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/projects/${project.slug}/tasks/${task.taskKey}$`));

  // By its key too, from the search button.
  await page.getByRole("button", { name: /^Search or jump to/ }).click();
  await palette.getByRole("combobox", { name: "Search or jump to" }).fill(task.taskKey);
  await expect(palette.getByRole("option", { name: new RegExp(task.title) })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();
});

// App bug: the task page looks the task up only in the project's task list as the app last loaded it
// (useTaskWithDescription in apps/web/src/entities/task/api/task-queries.ts), so a task made elsewhere after that
// (by a teammate, the API or an automation) and found in the palette, which loads tasks afresh, opens as "This task
// was not found in the current project." until the page is reloaded.
test.fixme("opens a task from the palette that was made after the page loaded", async ({
  page,
  api,
  project,
  projectPage: _project,
  unique,
}) => {
  const task = await api.createTask(project.id, { title: unique("E2E palette later") });

  await page.keyboard.press("ControlOrMeta+k");
  const palette = page.getByRole("dialog", { name: "Search or jump to" });
  await palette.getByRole("combobox", { name: "Search or jump to" }).fill(task.title);
  await palette.getByRole("option", { name: new RegExp(task.title) }).click();

  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
});
