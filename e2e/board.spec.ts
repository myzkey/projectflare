import { expect, test } from "./support/fixtures";
import { myUserId } from "./support/projects";
import { savesFinished } from "./support/app";

const statusColumns = ["Todo", "In Progress", "Review", "Done", "Archived"];

test("shows a column per status, in order, with its tasks", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Board") });
  const titles = new Map<string, string>([
    ["todo", unique("E2E todo")],
    ["in_progress", unique("E2E doing")],
    ["review", unique("E2E review")],
    ["done", unique("E2E done")],
    ["archived", unique("E2E archived")],
  ]);
  for (const [status, title] of titles) await api.createTask(project.id, { title, status });
  await api.createTask(project.id, { title: unique("E2E second todo"), status: "todo" });

  await app.openProject(project, "board");
  // The columns follow the project's statuses, in their order.
  for (const name of statusColumns) await expect(page.getByRole("region", { name, exact: true })).toBeAttached();
  const lefts: number[] = [];
  for (const name of statusColumns) {
    const box = await page.getByRole("region", { name, exact: true }).boundingBox();
    lefts.push(box?.x ?? Number.NaN);
  }
  expect(lefts).toEqual([...lefts].sort((a, b) => a - b));

  for (const [index, title] of [...titles.values()].entries()) {
    const column = page.getByRole("region", { name: statusColumns[index], exact: true });
    await expect(column.getByRole("article").filter({ hasText: title })).toBeVisible();
  }
  await expect(page.getByRole("region", { name: "Todo", exact: true }).getByRole("article")).toHaveCount(2);
  await expect(page.getByRole("region", { name: "Review", exact: true }).getByRole("article")).toHaveCount(1);
});

test("dragging a card to another column changes its status and survives a reload", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E Drag") });
  const task = await api.createTask(project.id, { title: unique("E2E drag me") });
  const todo = page.getByRole("region", { name: "Todo", exact: true });
  const done = page.getByRole("region", { name: "Done", exact: true });
  const review = page.getByRole("region", { name: "Review", exact: true });

  await app.openProject(project, "board");
  await todo.getByRole("article").filter({ hasText: task.title }).dragTo(review);
  await expect(review.getByRole("article").filter({ hasText: task.title })).toBeVisible();
  await expect(todo.getByRole("article").filter({ hasText: task.title })).toHaveCount(0);
  await expect.poll(async () => (await api.get<{ status: string }>(`/api/tasks/${task.id}`)).status).toBe("review");

  await review.getByRole("article").filter({ hasText: task.title }).dragTo(done);
  await expect(done.getByRole("article").filter({ hasText: task.title })).toBeVisible();
  await savesFinished(page);
  await page.reload();
  await expect(done.getByRole("article").filter({ hasText: task.title })).toBeVisible();
  await expect(review.getByRole("article").filter({ hasText: task.title })).toHaveCount(0);
  await expect.poll(async () => (await api.get<{ status: string }>(`/api/tasks/${task.id}`)).status).toBe("done");
});

test("adds a task from a column with that column's status", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Column add") });
  const title = unique("E2E from column");
  const review = page.getByRole("region", { name: "Review", exact: true });

  await app.openProject(project, "board");
  await review.getByRole("button", { name: "Add task" }).click();
  await expect(page).toHaveURL(/\/tasks\/new\?status=review$/);
  // The column's status is chosen once the statuses arrive.
  await expect(page.getByLabel("Status").getByRole("option", { name: "Review" })).toBeAttached();
  await expect(page.getByLabel("Status")).toHaveValue("review");
  await page.getByLabel("Task title").fill(title);
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();

  await app.nav("Board").click();
  await expect(review.getByRole("article").filter({ hasText: title })).toBeVisible();
  await savesFinished(page);
  await page.reload();
  await expect(review.getByRole("article").filter({ hasText: title })).toBeVisible();
});

test("filters the board and reopens the filter as a saved view", async ({ page, app, api, unique }) => {
  const project = await api.createProject({ name: unique("E2E Views") });
  const me = await myUserId(api);
  const mine = await api.createTask(project.id, { title: unique("E2E mine"), assigneeUserId: me });
  const unassigned = await api.createTask(project.id, { title: unique("E2E nobody's") });
  const viewName = unique("E2E My board");
  const todo = page.getByRole("region", { name: "Todo", exact: true });
  const viewMenu = page.getByRole("combobox", { name: "View", exact: true });

  await app.openProject(project, "board");
  await expect(todo.getByRole("article")).toHaveCount(2);
  // The search narrows the cards.
  await page.getByRole("searchbox", { name: "Search tasks" }).fill(unassigned.title);
  await expect(todo.getByRole("article").filter({ hasText: unassigned.title })).toBeVisible();
  await expect(todo.getByRole("article").filter({ hasText: mine.title })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Search tasks" }).fill("");
  await expect(todo.getByRole("article")).toHaveCount(2);

  // At the test's width the filters are behind one button, in a dialog; a choice applies at once.
  await page.getByRole("button", { name: "Filter" }).click();
  const filters = page.getByRole("dialog", { name: "Filter" });
  await filters.getByRole("combobox", { name: "Assignee", exact: true }).selectOption({ label: "Me" });
  await filters.getByRole("button", { name: "Show 1 task" }).click();
  await expect(filters).toBeHidden();
  await expect(todo.getByRole("article").filter({ hasText: mine.title })).toBeVisible();
  await expect(todo.getByRole("article").filter({ hasText: unassigned.title })).toHaveCount(0);

  await viewMenu.selectOption({ label: "Save current view…" });
  const dialog = page.getByRole("dialog", { name: "Save view" });
  await dialog.getByLabel("Name").fill(viewName);
  await dialog.getByRole("button", { name: "Save" }).click();
  await app.expectToast(`Saved view “${viewName}”`);
  await expect(dialog).toBeHidden();

  // Back to an unfiltered board: the view is in the menu, and choosing it filters again.
  await app.openProject(project, "board");
  await expect(todo.getByRole("article")).toHaveCount(2);
  await expect(viewMenu).toHaveValue("");
  await viewMenu.selectOption({ label: viewName });
  await expect(todo.getByRole("article").filter({ hasText: unassigned.title })).toHaveCount(0);
  await expect(todo.getByRole("article").filter({ hasText: mine.title })).toBeVisible();
  await expect(viewMenu.getByRole("option", { name: viewName, selected: true })).toBeAttached();

  // From the task list it opens the board with its filter.
  await app.nav("Tasks").click();
  await expect(page).toHaveURL(new RegExp(`/projects/${project.slug}/tasks`));
  await viewMenu.selectOption({ label: `${viewName} · Board` });
  await expect(page).toHaveURL(new RegExp(`/projects/${project.slug}/board\\?`));
  await expect(todo.getByRole("article").filter({ hasText: mine.title })).toBeVisible();
  await expect(todo.getByRole("article").filter({ hasText: unassigned.title })).toHaveCount(0);
  // Saved on the server: still there after a reload.
  await savesFinished(page);
  await page.reload();
  await expect(viewMenu.getByRole("option", { name: viewName, selected: true })).toBeAttached();
  await expect(todo.getByRole("article").filter({ hasText: unassigned.title })).toHaveCount(0);
});
