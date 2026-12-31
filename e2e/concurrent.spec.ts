import type { Browser, Page } from "@playwright/test";
import { expect, test } from "./support/people";
import { savesFinished } from "./support/app";
import { editTaskForm, openTask } from "./support/task-detail";

/**
 * Two people changing the same project at once (#308), end to end: each in a browser of their own, or the other one
 * through the API. What one changed is not lost under the other's later change, and a choice the other took away
 * meanwhile (a member, a category) is refused in words, shown as it was saved, and no longer offered.
 */

/** A browser of `email`'s own, in English, opened at `path`. */
async function browserOf(browser: Browser, baseURL: string | undefined, email: string, path: string) {
  const context = await browser.newContext({
    baseURL,
    extraHTTPHeaders: { "CF-Access-Authenticated-User-Email": email },
  });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem("projectflare.locale", "en"));
  await page.goto(path);
  return { page, close: () => context.close() };
}

const column = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const card = (page: Page, columnName: string, title: string) =>
  column(page, columnName).getByRole("article").filter({ hasText: title });

test("a card moved on a board that has not seen another person's move lands where it was moved, for both", async ({
  page,
  app,
  api,
  people,
  unique,
  browser,
  baseURL,
}) => {
  const project = await api.createProject({ name: unique("E2E two boards") });
  const task = await api.createTask(project.id, { title: unique("E2E moved twice") });
  const other = await people.create();
  await api.addMember(project.id, other.email, "editor");
  await app.openProject(project, "board");
  await expect(card(page, "Todo", task.title)).toBeVisible();
  const theirs = await browserOf(browser, baseURL, other.email, `/projects/${project.slug}/board`);

  await card(theirs.page, "Todo", task.title).dragTo(column(theirs.page, "Done"));
  await expect.poll(async () => (await api.get<{ status: string }>(`/api/tasks/${task.id}`)).status).toBe("done");
  // Mine still shows it in Todo, and moves it from there.
  await card(page, "Todo", task.title).dragTo(column(page, "Review"));
  await expect(card(page, "Review", task.title)).toBeVisible();
  await expect.poll(async () => (await api.get<{ status: string }>(`/api/tasks/${task.id}`)).status).toBe("review");
  await expect(app.toast).toHaveCount(0);

  await savesFinished(theirs.page);
  await theirs.page.reload();
  await expect(card(theirs.page, "Review", task.title)).toBeVisible();
  await expect(card(theirs.page, "Done", task.title)).toHaveCount(0);
  await theirs.close();
});

test("two people saving different fields of one task's form both keep theirs", async ({
  page,
  app,
  api,
  people,
  unique,
  browser,
  baseURL,
}) => {
  const project = await api.createProject({ name: unique("E2E two forms") });
  const task = await api.createTask(project.id, { title: unique("E2E two forms task"), priority: "low" });
  const other = await people.create();
  await api.addMember(project.id, other.email, "editor");
  const theirTitle = `${task.title} renamed`;
  await app.gotoProjectPage(project, `tasks/${task.taskKey}/edit`);
  await editTaskForm(page, task.title);
  const theirs = await browserOf(browser, baseURL, other.email, `/projects/${project.slug}/tasks/${task.taskKey}/edit`);
  await editTaskForm(theirs.page, task.title);

  await theirs.page.getByLabel("Task title").fill(theirTitle);
  await theirs.page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(theirs.page.getByRole("heading", { name: theirTitle, exact: true })).toBeVisible();
  await page.getByLabel("Priority").selectOption("urgent");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByRole("heading", { name: theirTitle, exact: true })).toBeVisible();
  expect(await api.get(`/api/tasks/${task.id}`)).toMatchObject({ title: theirTitle, priority: "urgent" });
  await theirs.close();
});

test("assigning someone who has just left the project says so, shows the task as saved and offers them no more", async ({
  page,
  app,
  api,
  people,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E left meanwhile") });
  const leaver = await people.create();
  await api.addMember(project.id, leaver.email, "editor");
  const task = await api.createTask(project.id, { title: unique("E2E assign the leaver") });
  // Opened by its link: the page shows the task from its own read, without the project's list.
  await openTask(page, app, project, task);
  const assignee = page.getByRole("region", { name: "Details" }).getByRole("combobox", { name: "Assignee" });
  await expect(assignee.getByRole("option", { name: leaver.name })).toBeAttached();

  await api.delete(`/api/projects/${project.id}/members/${leaver.userId}`);
  await assignee.selectOption({ label: leaver.name });

  await app.expectToast("Choose the assignee from the project's members.");
  await expect(assignee).toHaveValue("");
  await expect(assignee.getByRole("option", { name: leaver.name })).toHaveCount(0);
  expect((await api.get<{ assigneeUserId: string | null }>(`/api/tasks/${task.id}`)).assigneeUserId).toBeNull();
});

test("choosing a category someone has just deleted says so in words and offers it no more", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E deleted meanwhile") });
  const gone = await api.post<{ id: string; name: string }>(`/api/projects/${project.id}/categories`, {
    name: unique("E2E gone"),
  });
  const task = await api.createTask(project.id, { title: unique("E2E pick the gone one") });
  await openTask(page, app, project, task);
  const category = page.getByRole("region", { name: "Details" }).getByRole("combobox", { name: "Category" });
  await expect(category.getByRole("option", { name: gone.name })).toBeAttached();

  await api.delete(`/api/projects/${project.id}/categories/${gone.id}`);
  await category.selectOption({ label: gone.name });

  await app.expectToast("This category no longer exists. Choose another.");
  await expect(category).toHaveValue("");
  await expect(category.getByRole("option", { name: gone.name })).toHaveCount(0);
  expect((await api.get<{ categoryId: string | null }>(`/api/tasks/${task.id}`)).categoryId).toBeNull();
});
