import type { Page } from "@playwright/test";
import { savesFinished } from "./support/app";
import { expect, test } from "./support/people";
import { editTaskForm, openTask } from "./support/task-detail";

/**
 * What the editor suggests while writing (#290), end to end: `#` and a project's key suggest tasks, and choosing one
 * writes a reference that the page shows as a link to the task; `@` suggests the people who can see the project, and
 * choosing one writes a mention that reaches their inbox.
 */

/** A task's number, from its key (`WEB-12` → 12). */
const numberOf = (taskKey: string) => Number(taskKey.split("-").at(-1));

const commentCard = (page: Page, text: string) =>
  page.getByRole("region", { name: "Activity" }).getByRole("article").filter({ hasText: text });

test("a task chosen after # in a description, and after another project's key in a comment, links to it", async ({
  page,
  app,
  api,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E references") });
  const other = await api.createProject({ name: unique("E2E referenced elsewhere") });
  const word = unique("Target").replace(" ", "");
  const target = await api.createTask(project.id, { title: `${word} of the reference` });
  const elsewhere = await api.createTask(other.id, { title: unique("E2E in another project") });
  const task = await api.createTask(project.id, { title: unique("E2E referring") });

  // In the description: `#` and a word of its title suggest it; choosing writes its number.
  await openTask(page, app, project, task);
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await editTaskForm(page, task.title);
  const description = page.getByLabel("Description", { exact: true });
  await description.click();
  await description.pressSequentially(`See #${word.slice(0, 10)}`);
  const tasks = page.getByRole("listbox", { name: "Tasks" });
  await tasks.getByRole("option", { name: new RegExp(target.title) }).click();
  await expect(tasks).toBeHidden();
  await expect(description).toContainText(`See #${numberOf(target.taskKey)}`);
  await page.getByRole("button", { name: "Save", exact: true }).click();

  // Shown as a link named by its key, which opens it.
  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
  const saved = await api.get<{ description: string }>(`/api/tasks/${task.id}`);
  expect(saved.description).toContain(`See #${numberOf(target.taskKey)}`);
  const link = page.getByRole("region", { name: "Description" }).getByRole("link", { name: target.taskKey });
  await link.click();
  await expect(page.getByRole("heading", { name: target.title, exact: true })).toBeVisible();

  // In a comment: another project's key and `-` suggest its tasks; choosing writes the key.
  await openTask(page, app, project, task);
  const box = page.getByRole("textbox", { name: "Write a comment" });
  await box.click();
  await box.pressSequentially(`Blocked by ${other.key}-`);
  await tasks.getByRole("option", { name: new RegExp(elsewhere.title) }).click();
  await expect(box).toContainText(`Blocked by ${elsewhere.taskKey}`);
  await page.getByRole("button", { name: "Send comment" }).click();
  const card = commentCard(page, "Blocked by");
  await card.getByRole("link", { name: elsewhere.taskKey }).click();
  await expect(page.getByRole("heading", { name: elsewhere.title, exact: true })).toBeVisible();

  // A reference to nothing stays text: no suggestion for it, and no link.
  await openTask(page, app, project, task);
  await box.click();
  await box.pressSequentially("Also #99999");
  await expect(tasks.getByRole("option")).toHaveCount(0);
  await expect(page.getByText("No matching tasks")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Send comment" }).click();
  const plain = commentCard(page, "Also #99999");
  await expect(plain).toBeVisible();
  await expect(plain.getByRole("link")).toHaveCount(0);
});

test("a person chosen after @ in a comment is mentioned, and finds it in their inbox", async ({
  page,
  app,
  api,
  people,
  unique,
}) => {
  const reader = await people.create();
  const writer = await people.create();
  const outsider = await people.create();
  const project = await api.createProject({ name: unique("E2E mentions") });
  await api.addMember(project.id, reader.email, "editor");
  await api.addMember(project.id, writer.email, "editor");
  const task = await api.createTask(project.id, { title: unique("E2E mention target") });

  await writer.actAs(page);
  await openTask(page, app, project, task);
  const box = page.getByRole("textbox", { name: "Write a comment" });
  await box.click();
  // People's names here share their start: the writer and someone outside the project are not offered.
  await box.pressSequentially("Thanks @e2e-person");
  const people_ = page.getByRole("listbox", { name: "People" });
  await expect(people_.getByRole("option", { name: new RegExp(reader.name) })).toBeVisible();
  await expect(people_.getByRole("option", { name: new RegExp(writer.name) })).toHaveCount(0);
  await expect(people_.getByRole("option", { name: new RegExp(outsider.name) })).toHaveCount(0);
  // Narrowed by more of the name, and chosen with the keyboard.
  await box.pressSequentially(reader.name.slice("e2e-person".length));
  await expect(people_.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(people_).toBeHidden();
  const comment = unique("for the review");
  await box.pressSequentially(comment);
  await expect(box).toContainText(`Thanks @${reader.name} ${comment}`);
  await page.getByRole("button", { name: "Send comment" }).click();
  await expect(commentCard(page, comment)).toContainText(`@${reader.name}`);
  await savesFinished(page);

  await reader.actAs(page);
  await page.goto("/inbox");
  const item = page.getByRole("listitem").filter({ hasText: comment });
  await expect(item).toContainText(`${writer.name} mentioned you in ${task.taskKey}`);
  await expect(page.getByRole("button", { name: "Notifications (1 unread)" })).toBeVisible();
});
