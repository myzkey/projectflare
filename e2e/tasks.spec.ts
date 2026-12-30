import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { pasteMedia, pngFile } from "./support/media";
import { savesFinished } from "./support/app";

/** Opens the new task form once the project's statuses are in it. */
async function openNewTaskForm(page: Page) {
  await page.getByRole("button", { name: "New task" }).click();
  await expect(page).toHaveURL(/\/tasks\/new$/);
  await expect(page.getByLabel("Status").getByRole("option", { name: "Todo" })).toBeAttached();
}

test("creates a task and adds a comment", async ({ page, app, projectPage: _project, unique }) => {
  const taskTitle = unique("E2E task");
  const childTitle = unique("E2E child");
  const milestone = unique("E2E Milestone");
  const category = unique("QA");
  const commentBody = unique("E2E comment");
  // Comments are in the task's activity, with its changes.
  const comments = page.getByRole("region", { name: "Activity" });
  const media = page.getByRole("region", { name: "Attachments" });
  const commentBox = page.getByRole("textbox", { name: "Write a comment" });

  await openNewTaskForm(page);
  await page.getByLabel("Task title").fill(taskTitle);
  await page.getByLabel("Description", { exact: true }).fill("Created by Playwright");
  // The assignee is one of the project's members (locally, you).
  await page.getByLabel("Assignee").selectOption({ label: "local" });
  // A category is chosen from the project's, or made here.
  await page.getByLabel("Category").selectOption({ label: "+ New category…" });
  await page.getByLabel("New category name").fill(category);
  await page.getByLabel("Tags").fill("playwright, smoke");
  await page.getByRole("combobox", { name: "Milestone", exact: true }).fill(milestone);
  await page.getByRole("button", { name: "Add task" }).click();
  // A new task opens on its own page, which shows its milestone (the list has no milestone column).
  await expect(page.getByRole("heading", { name: taskTitle, exact: true })).toBeVisible();
  await expect(page.getByRole("main")).toContainText(milestone);
  await app.nav("Tasks").click();

  const taskRow = page.getByRole("row").filter({ hasText: taskTitle });
  await expect(taskRow).toBeVisible();
  await expect(taskRow).toContainText("local");
  await expect(taskRow.getByRole("listitem", { name: "playwright", exact: true })).toBeVisible();
  await expect(taskRow.getByRole("listitem", { name: "smoke", exact: true })).toBeVisible();
  await expect(taskRow).toContainText(category);

  await openNewTaskForm(page);
  await page.getByLabel("Task title").fill(childTitle);
  await page.getByLabel("Parent task").selectOption({ label: taskTitle });
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByRole("heading", { name: childTitle, exact: true })).toBeVisible();
  await app.nav("Tasks").click();

  await expect(page.getByRole("row").filter({ hasText: childTitle })).toHaveCount(0);
  await taskRow.getByRole("button", { name: "Show 1 subtask" }).click();
  await expect(page.getByRole("row").filter({ hasText: childTitle })).toBeVisible();
  await app.nav("Overview").click();
  await expect(page.getByRole("feed", { name: "Recent updates" })).toContainText(taskTitle);
  await app.nav("Tasks").click();

  await app.nav("Board").click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/board$/);
  const todo = page.getByRole("region", { name: "Todo", exact: true });
  const inProgress = page.getByRole("region", { name: "In Progress", exact: true });
  await expect(todo).toBeVisible();
  await expect(todo.getByRole("article").filter({ hasText: taskTitle })).toBeVisible();
  // On the board a task opens in a drawer from the side.
  await todo.getByRole("button", { name: taskTitle }).click();
  const drawer = page.getByRole("dialog", { name: taskTitle });
  await expect(drawer.getByRole("form", { name: "Write a comment" })).toBeVisible();
  await expect(page).toHaveURL(/\/board\?task=/);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  // Dragging a card to another column changes its status.
  await todo.getByRole("article").filter({ hasText: taskTitle }).dragTo(inProgress);
  await expect(inProgress.getByRole("article").filter({ hasText: taskTitle })).toBeVisible();
  await savesFinished(page);
  await page.reload();
  await expect(inProgress.getByRole("article").filter({ hasText: taskTitle })).toBeVisible();
  await app.nav("Tasks").click();
  // A click on the row (not its title, which is a link to the task's page) opens the task in a drawer; "Open page"
  // goes to its own page.
  await taskRow.getByRole("cell", { name: "In Progress", exact: true }).click();
  await expect(page).toHaveURL(/\/tasks\?task=/);
  await page.getByRole("dialog", { name: taskTitle }).getByRole("button", { name: "Open page" }).click();
  await expect(page.getByRole("heading", { name: taskTitle, exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/tasks\/[^/]+$/);

  await commentBox.fill(commentBody);
  await page.getByRole("button", { name: "Send comment" }).click();

  await expect(page.getByText(commentBody)).toBeVisible();

  // Attach from the comment box: the file is uploaded and its Markdown goes into the comment.
  await page.locator('form:has(input[name="body"]) input[type="file"]').setInputFiles(pngFile("task-image.png"));
  await expect(media.getByRole("article").filter({ hasText: "task-image.png" }).first()).toBeVisible();
  await expect(commentBox).toContainText("task-image.png");
  await page.getByRole("button", { name: "Send comment" }).click();
  await expect(comments.getByRole("article").getByRole("img", { name: "task-image.png" }).first()).toBeVisible();

  await pasteMedia(page, commentBox, "pasted-task.png");
  const pastedTaskAttachment = media.getByRole("article").filter({ hasText: "pasted-task.png" }).first();
  await expect(pastedTaskAttachment).toBeVisible();
  await expect(commentBox).toContainText("pasted-task.png");
  await expect(page.locator("input[name='body']")).toHaveValue(/pasted-task\.png/);
  await page.getByRole("button", { name: "Send comment" }).click();
  await expect(comments.getByRole("article").getByRole("img", { name: "pasted-task.png" }).first()).toBeVisible();
});

test("changes a task's status in the task and shows it in the list", async ({ page, app, api, unique }) => {
  // A project of its own: the list shows 50 tasks a page, by status, and the demo project fills up with other tests'
  // tasks, which would push this one to a later page.
  const project = await api.createProject({ name: unique("E2E workflow") });
  const task = await api.createTask(project.id, { title: unique("E2E status") });
  const taskRow = page.getByRole("row").filter({ hasText: task.title });

  // The list shows the status; it is changed in the task (or on the board).
  await app.gotoProjectPage(project, `tasks/${task.taskKey}`);
  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
  // The new status shows at once, before the server has it: the reload below waits for the save.
  const saved = page.waitForResponse(
    (response) => response.request().method() === "PATCH" && response.url().endsWith(`/api/tasks/${task.id}`),
  );
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("review");
  await expect(page.getByRole("combobox", { name: "Status", exact: true })).toHaveValue("review");

  await app.nav("Tasks").click();
  await expect(taskRow.getByRole("cell", { name: "Review", exact: true })).toBeVisible();
  // The change is saved, not only shown. While it is on its way the page asks before it is left (a reload then would
  // lose it), so the reload waits until the page has the answer too.
  expect((await saved).ok()).toBe(true);
  await savesFinished(page);
  await page.reload();
  await expect(taskRow.getByRole("cell", { name: "Review", exact: true })).toBeVisible();
});

test("keeps what was typed in the new task form before the statuses arrived", async ({
  page,
  app,
  project,
  unique,
}) => {
  const title = unique("E2E typed early");
  // The project's statuses are held back until the title is typed.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/api/projects/${project.id}/statuses`, async (route) => {
    await held;
    await route.continue();
  });

  const status = page.getByRole("combobox", { name: "Status", exact: true });
  await app.gotoProjectPage(project, "tasks/new");
  await expect(status.getByRole("option")).toHaveCount(0);
  await page.getByLabel("Task title").fill(title);
  release();
  await expect(status.getByRole("option", { name: "Todo" })).toBeAttached();

  await expect(page.getByLabel("Task title")).toHaveValue(title);
  await expect(status).toHaveValue("todo");
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
});

test("a written comment keeps its box when Send takes the focus, so the first click sends it", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E comment box") });
  const task = await api.createTask(project.id, { title: unique("E2E comment box") });
  // Without the box's growing animation, its size is read where it ends.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await app.gotoProjectPage(project, `tasks/${task.taskKey}`);
  const form = page.getByRole("form", { name: "Write a comment" });
  const box = form.getByRole("textbox", { name: "Write a comment" });
  const send = form.getByRole("button", { name: "Send comment" });
  const bold = form.getByRole("button", { name: "Bold" });

  // Idle and empty: one line, without the formatting buttons.
  await expect(bold).toBeHidden();
  await box.click();
  await expect(bold).toBeVisible();
  const text = unique("E2E sent at once");
  await box.pressSequentially(text);
  const minHeight = () => box.evaluate((element) => getComputedStyle(element).minHeight);
  const roomWhileWriting = await minHeight();

  // Pressing Send moves the focus to it before the click ends: the box must not shrink under the pointer then.
  await send.focus();
  await expect(bold).toBeVisible();
  expect(await minHeight()).toBe(roomWhileWriting);
  await send.click();
  await expect(
    page.getByRole("region", { name: "Activity" }).getByRole("article").filter({ hasText: text }),
  ).toBeVisible();
  // Sent, the box is empty again and folds back to one line once left.
  await expect(box).toHaveText("");
  await page.getByRole("heading", { name: task.title, exact: true }).click();
  await expect(bold).toBeHidden();
});
