import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";
import { pngFile } from "./support/media";
import { editTaskForm, openTask } from "./support/task-detail";
import { savesFinished } from "./support/app";

/** The activity (comments and changes) of the task open. */
const activity = (page: Page) => page.getByRole("list", { name: "Activity" });

/** Opens the edit form of the task open, from its menu, once it holds the task. */
async function openEditForm(page: Page, title: string) {
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  return editTaskForm(page, title);
}

test("edits a task's title and Markdown description, which renders on its page", async ({
  page,
  app,
  api,
  project,
  unique,
}) => {
  const task = await api.createTask(project.id, { title: unique("E2E edit") });
  const newTitle = unique("E2E edited");
  await openTask(page, app, project, task);

  await openEditForm(page, task.title);
  await page.getByLabel("Task title").fill(newTitle);
  // The description is a rich editor: Markdown typed into it (a heading, bold) is kept as Markdown.
  const description = page.getByLabel("Description", { exact: true });
  await description.click();
  await page.keyboard.type("# Release notes");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Ship it **today**");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByRole("heading", { name: newTitle, exact: true })).toBeVisible();
  const shown = page.getByRole("region", { name: "Description" });
  await expect(shown.getByRole("heading", { name: "Release notes" })).toBeVisible();
  await expect(shown.locator("strong", { hasText: "today" })).toBeVisible();
  // Saved, not only shown.
  const saved = await api.get<{ title: string; description: string }>(`/api/tasks/${task.id}`);
  expect(saved.title).toBe(newTitle);
  expect(saved.description).toContain("# Release notes");
  expect(saved.description).toContain("**today**");
  await savesFinished(page);
  await page.reload();
  await expect(shown.getByRole("heading", { name: "Release notes" })).toBeVisible();
});

test("loads an external image in a description only when asked", async ({ page, app, api, project, unique }) => {
  // Another site's image: answered here (no network), and counted to see when it is asked for.
  const imageUrl = "https://images.example.test/e2e/diagram.png";
  const requests: string[] = [];
  await page.route("https://images.example.test/**", async (route) => {
    requests.push(route.request().url());
    await route.fulfill({ status: 200, contentType: "image/png", body: pngFile("diagram.png").buffer });
  });
  const task = await api.createTask(project.id, {
    title: unique("E2E external image"),
    description: `Before the picture.\n\n![Architecture](${imageUrl})`,
  });
  await openTask(page, app, project, task);

  const shown = page.getByRole("region", { name: "Description" });
  await expect(shown).toContainText("External image not loaded");
  await expect(shown.getByRole("link", { name: "images.example.test" })).toHaveAttribute("href", imageUrl);
  await expect(shown.getByRole("img", { name: "Architecture" })).toHaveCount(0);
  expect(requests).toEqual([]);

  await shown.getByRole("button", { name: "Load external image" }).click();
  await expect(shown.getByRole("img", { name: "Architecture" })).toHaveAttribute("src", imageUrl);
  await expect.poll(() => requests).toEqual([imageUrl]);
  await expect(shown).not.toContainText("External image not loaded");
});

test("refuses a due date before the start date, then saves both dates", async ({ page, app, api, project, unique }) => {
  const task = await api.createTask(project.id, { title: unique("E2E dates") });
  await openTask(page, app, project, task);
  await openEditForm(page, task.title);

  // Next year, whenever this runs: a date of another year is shown with its year.
  const year = new Date().getFullYear() + 1;
  const shown = (day: number) =>
    new Date(year, 2, day).toLocaleDateString("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  const due = page.getByLabel("Due", { exact: true });
  await page.getByLabel("Start", { exact: true }).fill(`${year}-03-10`);
  await due.fill(`${year}-03-05`);
  await expect(page.getByText("The due date must be on or after the start date.")).toBeVisible();
  await expect(due).toHaveAttribute("aria-invalid", "true");
  // The form is not sent: it stays open and the task keeps no dates.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByLabel("Task title")).toBeVisible();
  const unchanged = await api.get<{ startsOn: string | null; dueOn: string | null }>(`/api/tasks/${task.id}`);
  expect(unchanged).toMatchObject({ startsOn: null, dueOn: null });

  await due.fill(`${year}-03-20`);
  await expect(page.getByText("The due date must be on or after the start date.")).toBeHidden();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
  const details = page.getByRole("region", { name: "Details" });
  await expect(details.getByRole("button", { name: "Start" })).toHaveText(shown(10));
  await expect(details.getByRole("button", { name: "Due" })).toHaveText(shown(20));
  const saved = await api.get<{ startsOn: string | null; dueOn: string | null }>(`/api/tasks/${task.id}`);
  expect(saved).toMatchObject({ startsOn: `${year}-03-10`, dueOn: `${year}-03-20` });
});

test("sets the assignee, category, milestone and tags, and the activity shows the changes", async ({
  page,
  app,
  api,
  unique,
}) => {
  // A project of its own: a category and a milestone are made in it.
  const project = await api.createProject({ name: unique("E2E properties") });
  const category = unique("E2E category");
  const milestone = unique("E2E milestone");
  await api.post(`/api/projects/${project.id}/categories`, { name: category });
  const task = await api.createTask(project.id, { title: unique("E2E properties task") });
  await openTask(page, app, project, task);
  const details = page.getByRole("region", { name: "Details" });

  // The assignee and the category change in place.
  await details.getByRole("combobox", { name: "Assignee" }).selectOption({ label: "local" });
  await details.getByRole("combobox", { name: "Category" }).selectOption({ label: category });
  await expect(activity(page)).toContainText("Assignee");
  await expect(activity(page)).toContainText("Category");

  // The milestone and the tags are set in the form.
  await openEditForm(page, task.title);
  await page.getByRole("combobox", { name: "Milestone", exact: true }).fill(milestone);
  await page.getByLabel("Tags").fill("e2e-alpha, e2e-beta");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();

  await savesFinished(page);
  await page.reload();
  await expect(details.getByRole("combobox", { name: "Assignee" })).toHaveValue(/.+/);
  await expect(details.getByRole("combobox", { name: "Assignee" }).locator("option:checked")).toHaveText("local");
  await expect(details.getByRole("combobox", { name: "Category" }).locator("option:checked")).toHaveText(category);
  await expect(details).toContainText(milestone);
  await expect(details.getByRole("listitem", { name: "e2e-alpha", exact: true })).toBeVisible();
  await expect(details.getByRole("listitem", { name: "e2e-beta", exact: true })).toBeVisible();
  // Every change is in the activity, by whom.
  for (const field of ["Assignee", "Category", "Milestone", "Tags"]) await expect(activity(page)).toContainText(field);
  await expect(activity(page)).toContainText("local");
});

test("adds subtasks and ticks one off", async ({ page, app, api, project, unique }) => {
  const task = await api.createTask(project.id, { title: unique("E2E parent") });
  const first = unique("E2E subtask one");
  const second = unique("E2E subtask two");
  await openTask(page, app, project, task);

  await page.getByRole("region", { name: "Add" }).getByRole("button", { name: "Subtask" }).click();
  // Enter saves a subtask and keeps the field open for the next one.
  const field = page.getByRole("textbox", { name: "Subtask title" });
  await field.fill(first);
  await field.press("Enter");
  const subtasks = page.getByRole("list", { name: "Subtasks" });
  await expect(subtasks.getByRole("checkbox", { name: first })).toBeVisible();
  await field.fill(second);
  await field.press("Enter");
  await expect(subtasks.getByRole("checkbox", { name: second })).toBeVisible();
  const section = page.getByRole("region", { name: "Subtasks" });
  await expect(section).toContainText("0 of 2 done");

  // Ticking one moves it to a done status (the box follows the saved status).
  await subtasks.getByRole("checkbox", { name: first }).click();
  await expect(subtasks.getByRole("checkbox", { name: first })).toBeChecked();
  await expect(section).toContainText("1 of 2 done");
  await savesFinished(page);
  await page.reload();
  await expect(subtasks.getByRole("checkbox", { name: first })).toBeChecked();
  await expect(subtasks.getByRole("checkbox", { name: second })).not.toBeChecked();

  // A subtask opens on its own page, under its parent.
  await subtasks.getByRole("button", { name: new RegExp(second) }).click();
  await expect(page.getByRole("heading", { name: second, exact: true })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Parent tasks" })).toContainText(task.title);
});

test("links a dependency and refuses one that would make a loop", async ({ page, app, api, unique }) => {
  // A project of its own: the dialog lists every dependency of the project.
  const project = await api.createProject({ name: unique("E2E dependencies") });
  const design = await api.createTask(project.id, { title: unique("E2E design") });
  const build = await api.createTask(project.id, { title: unique("E2E build") });
  const release = await api.createTask(project.id, { title: unique("E2E release") });
  // Release already waits for build.
  await api.post(`/api/tasks/${release.id}/dependencies`, { dependsOnTaskId: build.id });
  await openTask(page, app, project, build);

  await page.getByRole("region", { name: "Blocks" }).getByRole("button", { name: "Edit" }).click();
  const dialog = page.getByRole("dialog", { name: "Dependencies" });
  await dialog.getByLabel("Do first").selectOption({ label: design.title });
  await dialog.getByLabel("Then start").selectOption({ label: build.title });
  await dialog.getByRole("button", { name: "Link tasks" }).click();
  await expect(dialog).toContainText("2 dependencies");

  // Build waits for release, which waits for build: a loop.
  await dialog.getByLabel("Do first").selectOption({ label: release.title });
  await dialog.getByLabel("Then start").selectOption({ label: build.title });
  await dialog.getByRole("button", { name: "Link tasks" }).click();
  await app.expectToast("This dependency would make a loop.");
  await expect(dialog).toContainText("2 dependencies");
  await dialog.getByRole("button", { name: "Dismiss" }).click();

  const waitsFor = page.getByRole("list", { name: "Waits for" });
  await expect(waitsFor.getByRole("button", { name: new RegExp(design.title) })).toBeVisible();
  await expect(waitsFor.getByRole("button", { name: new RegExp(release.title) })).toHaveCount(0);
  await savesFinished(page);
  await page.reload();
  await expect(waitsFor.getByRole("button", { name: new RegExp(design.title) })).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Blocks" }).getByRole("button", { name: new RegExp(release.title) }),
  ).toBeVisible();
});

test("lets the author edit a comment and marks it edited", async ({ page, app, api, project, unique }) => {
  const task = await api.createTask(project.id, { title: unique("E2E comment edit") });
  const body = unique("E2E first words");
  const corrected = unique("E2E corrected words");
  await api.post(`/api/tasks/${task.id}/comments`, { body });
  await openTask(page, app, project, task);

  const comment = activity(page).getByRole("article").filter({ hasText: body });
  await expect(comment).not.toContainText("edited");
  await comment.getByRole("button", { name: "Edit comment" }).click();
  const editor = page.getByRole("textbox", { name: "Edit comment" });
  await editor.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(corrected);
  await page.getByRole("form", { name: "Edit comment" }).getByRole("button", { name: "Save" }).click();

  const edited = activity(page).getByRole("article").filter({ hasText: corrected });
  await expect(edited).toContainText("edited");
  await expect(activity(page)).not.toContainText(body);
  await savesFinished(page);
  await page.reload();
  await expect(edited).toContainText("edited");
});

test("does not offer to edit someone else's comment", async ({ page, app, api, project }) => {
  // A demo task with comments by other people (scripts/seed): only read.
  const tasks = await api.get<{ id: string; title: string; taskKey: string }[]>(`/api/projects/${project.id}/tasks`);
  const seeded = tasks.find((task) => task.title === "Enforce organization and project roles");
  if (!seeded) throw new Error("The demo task with comments is missing");
  await openTask(page, app, project, seeded);
  const others = activity(page).getByRole("article").filter({ hasText: "閲覧者でログインして" });
  await expect(others).toBeVisible();
  await expect(others.getByRole("button", { name: "Edit comment" })).toHaveCount(0);
});

test("uploads an attachment and enlarges it", async ({ page, app, api, project, unique }) => {
  const task = await api.createTask(project.id, { title: unique("E2E attachment") });
  await openTask(page, app, project, task);

  await page
    .getByRole("region", { name: "Add" })
    .getByLabel("Attachment")
    .last()
    .setInputFiles(pngFile("e2e-shot.png"));
  const attachments = page.getByRole("region", { name: "Attachments" });
  await expect(attachments.getByRole("article").filter({ hasText: "e2e-shot.png" })).toBeVisible();
  await savesFinished(page);
  await page.reload();
  await expect(attachments.getByRole("article").filter({ hasText: "e2e-shot.png" })).toBeVisible();

  await attachments.getByRole("button", { name: "Enlarge image: e2e-shot.png" }).click();
  const viewer = page.getByRole("dialog", { name: "e2e-shot.png" });
  await expect(viewer.getByRole("img", { name: "e2e-shot.png" })).toBeVisible();
  await expect(viewer.getByRole("link", { name: "Open the original in a new tab" })).toHaveAttribute(
    "href",
    /\/api\/.+/,
  );
  await page.keyboard.press("Escape");
  await expect(viewer).toBeHidden();
});

test("keeps another person's change to a field the form did not touch", async ({ page, app, api, project, unique }) => {
  const task = await api.createTask(project.id, { title: unique("E2E merge"), priority: "low" });
  const newTitle = unique("E2E merged title");
  await openTask(page, app, project, task);
  await openEditForm(page, task.title);

  // Meanwhile someone else raises the priority.
  await api.updateTask(task.id, { priority: "urgent" });
  await page.getByLabel("Task title").fill(newTitle);
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByRole("heading", { name: newTitle, exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Details" }).getByRole("combobox", { name: "Priority" })).toHaveValue(
    "urgent",
  );
  const saved = await api.get<{ title: string; priority: string }>(`/api/tasks/${task.id}`);
  expect(saved).toMatchObject({ title: newTitle, priority: "urgent" });
});

test("tells of a conflict instead of overwriting a change made elsewhere to the same field", async ({
  page,
  app,
  api,
  project,
  unique,
}) => {
  const task = await api.createTask(project.id, { title: unique("E2E conflict") });
  const theirs = unique("E2E their title");
  const mine = unique("E2E my title");
  await openTask(page, app, project, task);
  await openEditForm(page, task.title);

  await api.updateTask(task.id, { title: theirs });
  await page.getByLabel("Task title").fill(mine);
  await page.getByRole("button", { name: "Save", exact: true }).click();

  await app.expectToast("Someone else changed this task. Reload it and try again.");
  const saved = await api.get<{ title: string }>(`/api/tasks/${task.id}`);
  expect(saved.title).toBe(theirs);
});

test("keeps what was typed in the edit form before the task's description arrived", async ({
  page,
  app,
  api,
  project,
  unique,
}) => {
  const task = await api.createTask(project.id, { title: unique("E2E early edit"), description: "Kept as it was" });
  const newTitle = unique("E2E typed early");
  // The task read on its own (with its description) is held back until the title is typed.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/api/tasks/${task.id}`, async (route) => {
    if (route.request().method() === "GET") await held;
    await route.continue();
  });

  await app.gotoProjectPage(project, `tasks/${task.taskKey}/edit`);
  await expect(page.getByLabel("Task title")).toHaveValue(task.title);
  await page.getByLabel("Task title").fill(newTitle);
  release();
  await expect(page.getByLabel("Description", { exact: true })).toContainText("Kept as it was");

  await expect(page.getByLabel("Task title")).toHaveValue(newTitle);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: newTitle, exact: true })).toBeVisible();
  const saved = await api.get<{ title: string; description: string }>(`/api/tasks/${task.id}`);
  expect(saved).toMatchObject({ title: newTitle, description: "Kept as it was" });
});
