import { expect, type Page } from "@playwright/test";
import type { Project } from "./api";
import type { App } from "./app";

/**
 * Opens a task's own page by its key and waits for its title and for the task read on its own (the list has no
 * descriptions), so the page holds the whole task. Opened by its link, the page reads it by its key (the project's
 * list is not read); with the list already loaded, by its id.
 */
export async function openTask(
  page: Page,
  app: App,
  project: Pick<Project, "slug">,
  task: { id: string; title: string; taskKey: string },
) {
  const paths = [`/api/tasks/${task.id}`, `/tasks/${encodeURIComponent(task.taskKey)}`];
  const detail = page.waitForResponse((response) => {
    const path = new URL(response.url()).pathname;
    return (
      response.request().method() === "GET" &&
      response.ok() &&
      path.startsWith("/api/") &&
      paths.some((end) => path.endsWith(end))
    );
  });
  await app.gotoProjectPage(project, `tasks/${task.taskKey}`);
  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
  await detail;
}

/**
 * Waits until the edit form holds the task and its statuses.
 */
export async function editTaskForm(page: Page, title: string) {
  await expect(page).toHaveURL(/\/tasks\/[^/]+\/edit$/);
  await expect(page.getByLabel("Task title")).toHaveValue(title);
  await expect(page.getByLabel("Status").getByRole("option", { name: "Todo" })).toBeAttached();
}

/** The comment with this text, in the open task's activity. */
export function commentCard(page: Page, text: string) {
  return page.getByRole("region", { name: "Activity" }).getByRole("article").filter({ hasText: text });
}
