import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { editTaskForm, openTask } from "./support/task-detail";

/**
 * A save that fails (#299), end to end: with the server failing (its own answer to an unexpected error) or no network,
 * saving a task, a comment and a wiki page says so in words, not as a request path or the browser's "Failed to fetch",
 * and what was written stays in the form to be sent again, which then saves it.
 */

const failures = {
  server: {
    message: "Something went wrong on the server. Try again in a moment.",
    fail: (route: Parameters<Parameters<Page["route"]>[1]>[0]) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: '{"error":"internal_error","requestId":"e2e"}',
      }),
  },
  offline: {
    message: "Could not reach the server. Check your connection and try again.",
    fail: (route: Parameters<Parameters<Page["route"]>[1]>[0]) => route.abort("internetdisconnected"),
  },
};

/** Fails every change sent to the API (reads go through) until the returned function is called. */
async function failChanges(page: Page, failure: keyof typeof failures) {
  const pattern = "**/api/**";
  await page.route(pattern, (route) =>
    route.request().method() === "GET" ? route.continue() : failures[failure].fail(route),
  );
  return () => page.unroute(pattern);
}

for (const failure of ["server", "offline"] as const) {
  const { message } = failures[failure];

  test(`a task's edit that fails (${failure}) says so and keeps the form to save again`, async ({
    page,
    app,
    api,
    project,
    unique,
  }) => {
    const task = await api.createTask(project.id, { title: unique("E2E failed edit") });
    const mine = `${task.title} mine`;
    await openTask(page, app, project, task);
    await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await editTaskForm(page, task.title);

    const restore = await failChanges(page, failure);
    await page.getByLabel("Task title").fill(mine);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await app.expectToast(message);
    await expect(page).toHaveURL(/\/edit$/);
    await expect(page.getByLabel("Task title")).toHaveValue(mine);
    expect((await api.get<{ title: string }>(`/api/tasks/${task.id}`)).title).toBe(task.title);

    await restore();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("heading", { name: mine, exact: true })).toBeVisible();
    expect((await api.get<{ title: string }>(`/api/tasks/${task.id}`)).title).toBe(mine);
  });

  test(`a comment that fails (${failure}) says so and keeps what was written to send again`, async ({
    page,
    app,
    api,
    project,
    unique,
  }) => {
    const task = await api.createTask(project.id, { title: unique("E2E failed comment") });
    const words = unique("E2E my comment");
    await openTask(page, app, project, task);
    const activity = page.getByRole("list", { name: "Activity" });
    const write = page.getByRole("textbox", { name: "Write a comment" });

    const restore = await failChanges(page, failure);
    await write.click();
    await write.pressSequentially(words);
    await page.getByRole("button", { name: "Send comment" }).click();
    await app.expectToast(message);
    await expect(write).toHaveText(words);
    await expect(activity.getByRole("article").filter({ hasText: words })).toHaveCount(0);

    await restore();
    await page.getByRole("button", { name: "Send comment" }).click();
    await expect(activity.getByRole("article").filter({ hasText: words })).toBeVisible();
    await expect(write).toHaveText("");
  });

  test(`a wiki page's save that fails (${failure}) says so and keeps the page to save again`, async ({
    page,
    app,
    api,
    unique,
  }) => {
    const project = await api.createProject({ name: unique("E2E failed wiki") });
    const wiki = await api.createWikiPage(project.id, {
      title: unique("E2E wiki page"),
      slug: unique("e2e-failed").replace(" ", "-"),
      bodyMarkdown: "As it was",
    });
    const words = unique("Written while failing");
    await app.gotoProjectPage(project, `wiki?wiki=${wiki.slug}`);
    const article = page.getByRole("region", { name: wiki.title });
    await article.getByRole("button", { name: "Edit" }).click();
    const body = page.getByLabel("Markdown body");
    await expect(body).toContainText("As it was");

    const restore = await failChanges(page, failure);
    await body.fill(words);
    await page.getByRole("button", { name: "Save page" }).click();
    await app.expectToast(message);
    await expect(body).toHaveText(words);

    await restore();
    await page.getByRole("button", { name: "Save page" }).click();
    await expect(article).toContainText(words);
    await expect(body).toHaveCount(0);
  });
}
