import { expect, test } from "./support/people";
import { savesFinished } from "./support/app";

test("a mention in a comment reaches the inbox, is read there and opens the task", async ({
  page,
  api,
  people,
  unique,
}) => {
  // Two new people, so the reader's inbox holds only this mention whatever else runs.
  const reader = await people.create();
  const writer = await people.create();
  const project = await api.createProject({ name: unique("E2E inbox") });
  await api.addMember(project.id, reader.email, "editor");
  await api.addMember(project.id, writer.email, "editor");
  const task = await api.createTask(project.id, { title: unique("E2E mentioned") });
  const comment = unique("Please review");
  const response = await writer.request.post(`/api/tasks/${task.id}/comments`, {
    data: { body: `@${reader.name} ${comment}` },
  });
  expect(response.ok(), await response.text()).toBe(true);

  await reader.actAs(page);
  await page.goto("/inbox");
  // The tab tells how many are unread.
  const unreadTab = page.getByRole("button", { name: "Notifications (1 unread)" });
  const item = page.getByRole("listitem").filter({ hasText: comment });
  await expect(item).toContainText(`${writer.name} mentioned you in ${task.taskKey}`);
  await expect(unreadTab).toBeVisible();

  await item.getByRole("button", { name: "Mark as read" }).click();
  await expect(item.getByRole("button", { name: "Mark as unread" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
  await expect(unreadTab).toBeHidden();
  // Saved, not only shown.
  await savesFinished(page);
  await page.reload();
  await expect(item.getByRole("button", { name: "Mark as unread" })).toBeVisible();
  await page.getByRole("button", { name: "Unread", exact: true }).click();
  await expect(page.getByText("No unread notifications.")).toBeVisible();
  await page.getByRole("button", { name: "All", exact: true }).click();

  await item.getByText(comment).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${project.slug}/tasks/`));
  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Activity" })).toContainText(comment);
});
