import { expect, type Page } from "@playwright/test";
import type { Project } from "./api";
import type { App } from "./app";

/**
 * Opens a task's own page by its key and waits for its title and for the task read on its own (the list has no
 * descriptions): the edit form opened before that starts again when it comes, dropping what was typed.
 */
export async function openTask(
  page: Page,
  app: App,
  project: Pick<Project, "slug">,
  task: { id: string; title: string; taskKey: string },
) {
  const detail = page.waitForResponse(
    (response) => new URL(response.url()).pathname === `/api/tasks/${task.id}` && response.request().method() === "GET",
  );
  await app.gotoProjectPage(project, `tasks/${task.taskKey}`);
  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
  await detail;
}

/**
 * Waits until the edit form holds the task: it starts again when the task's statuses and description arrive, which
 * would drop what was typed before.
 */
export async function editTaskForm(page: Page, title: string) {
  await expect(page).toHaveURL(/\/tasks\/[^/]+\/edit$/);
  await expect(page.getByLabel("Task title")).toHaveValue(title);
  await expect(page.getByLabel("Status").getByRole("option", { name: "Todo" })).toBeAttached();
}
