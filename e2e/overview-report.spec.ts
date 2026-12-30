import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";

/**
 * A project's overview and its progress report (#285), opened in the browser on a project made for the test: each
 * shows what the project's tasks say, and nothing fails on the way (no console error, no failed API call).
 */

/** A day as YYYY-MM-DD, `days` from today in the browser's time zone (the one the report counts in). */
function day(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

/** Collects console errors and failed API answers while the page is used. */
function watchFailures(page: Page) {
  const failures: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") failures.push(`console: ${message.text()}`);
  });
  page.on("pageerror", (error) => failures.push(`page: ${error.message}`));
  page.on("response", (response) => {
    if (response.url().includes("/api/") && response.status() >= 500) {
      failures.push(`${response.request().method()} ${response.url()} → ${response.status()}`);
    }
  });
  return failures;
}

test("the overview shows the project, what is overdue or due soon, and its empty milestones", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E overview"), description: "Ships the overview." });
  const late = await api.createTask(project.id, { title: unique("E2E late"), dueOn: day(-2) });
  await api.createTask(project.id, { title: unique("E2E open") });
  const finished = await api.createTask(project.id, { title: unique("E2E finished"), dueOn: day(-1) });
  await api.updateTask(finished.id, { status: "done" });
  const failures = watchFailures(page);

  await app.openProject(project);
  // The default cards: the overdue task (not the open one without a date, nor the done one), the project's
  // description, and milestones still to set.
  const dueSoon = page.getByRole("list", { name: "Overdue and due soon" });
  await expect(dueSoon).toContainText(late.title);
  await expect(dueSoon.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByText("Ships the overview.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Set milestones" })).toBeVisible();
  expect(failures).toEqual([]);
});

test("the report counts the period's tasks, lists them, and moves between periods", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E report") });
  const done = await api.createTask(project.id, { title: unique("E2E shipped") });
  await api.updateTask(done.id, { status: "done" });
  const late = await api.createTask(project.id, { title: unique("E2E overdue"), dueOn: day(-1) });
  const next = await api.createTask(project.id, { title: unique("E2E next"), dueOn: day(7) });
  const failures = watchFailures(page);

  // This month: the three tasks are new, one is done, one is past its due date.
  await app.gotoProjectPage(project, "report?period=month");
  const tile = (label: string) => page.getByText(label, { exact: true }).locator("xpath=..");
  await expect(tile("New tasks")).toContainText("3");
  await expect(tile("Completed")).toContainText("1");
  await expect(page.getByRole("list", { name: "Completed tasks" })).toContainText(done.title);
  await expect(page.getByRole("list", { name: "Open tasks past their due date" })).toContainText(late.title);
  await expect(page.getByRole("button", { name: "Copy Markdown" })).toBeEnabled();

  // The month before had none of them.
  await page.getByRole("button", { name: "Previous period" }).click();
  await expect(page).toHaveURL(/date=/);
  await expect(tile("New tasks")).toContainText("0");
  await expect(page.getByRole("list", { name: "Completed tasks" })).toHaveCount(0);
  await page.getByRole("button", { name: "Current period" }).click();
  await expect(tile("New tasks")).toContainText("3");

  // This week: the task due in seven days is due in the next week, and the overdue one still is.
  // Switching keeps the month's first day, which may be another week: go to the current one (already there in the
  // month's first week, where the button is off).
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await expect(page).not.toHaveURL(/period=month/);
  const current = page.getByRole("button", { name: "Current period" });
  if (await current.isEnabled()) await current.click();
  await expect(current).toBeDisabled();
  await expect(page.getByRole("list", { name: "Due in the next period" })).toContainText(next.title);
  await expect(page.getByRole("list", { name: "Open tasks past their due date" })).toContainText(late.title);
  expect(failures).toEqual([]);
});
