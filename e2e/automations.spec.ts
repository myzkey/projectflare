import type { Page } from "@playwright/test";
import type { Project } from "./support/api";
import { expect, test } from "./support/people";
import { savesFinished } from "./support/app";

/** The automation rules of a project: Settings → Integrations → Automations. */
async function openAutomations(page: Page, project: Project) {
  await page.goto(`/projects/${project.slug}/settings?tab=integrations&section=automations`);
  await expect(page.getByRole("button", { name: "Add rule" })).toBeVisible();
}

test("a rule made in the UI runs when a task is done and shows in the recent runs", async ({
  page,
  app,
  api,
  people,
  unique,
}) => {
  const ruleName = unique("E2E when done");
  // A project of its own: its rule would otherwise act on every task other tests finish in the demo project.
  const project = await api.createProject({ name: unique("E2E automations") });
  const reviewer = await people.create();
  await api.addMember(project.id, reviewer.email, "editor");
  const task = await api.createTask(project.id, { title: unique("E2E automated"), priority: "low" });

  await openAutomations(page, project);
  await page.getByRole("button", { name: "Add rule" }).click();
  const dialog = page.getByRole("dialog", { name: "Add rule" });
  await dialog.getByLabel("Rule name").fill(ruleName);
  await expect(dialog.getByRole("combobox", { name: "Trigger" })).toHaveValue("task.status_changed");
  await dialog.getByRole("combobox", { name: "To", exact: true }).selectOption({ label: "Done" });
  await dialog.getByRole("button", { name: "Add action" }).click();
  await dialog.getByRole("combobox", { name: "Action", exact: true }).selectOption({ label: "Set assignee" });
  await dialog.getByRole("combobox", { name: "Assignee", exact: true }).selectOption({ label: reviewer.name });
  await dialog.getByRole("button", { name: "Add action" }).click();
  await dialog.getByRole("combobox", { name: "Action", exact: true }).nth(1).selectOption({ label: "Change priority" });
  await dialog.getByRole("combobox", { name: "Priority", exact: true }).selectOption("high");
  await dialog.getByRole("button", { name: "Save" }).click();
  await app.expectToast("Rule saved.");
  await expect(dialog).toBeHidden();

  const rule = page.getByRole("list", { name: "Automations" }).getByRole("listitem").filter({ hasText: ruleName });
  await expect(rule).toContainText("the status becomes “Done”");
  await expect(rule).toContainText(`assign to ${reviewer.name} → set priority to “high”`);

  // Finishing the task starts the rule.
  await app.gotoProjectPage(project, `tasks/${task.taskKey}`);
  await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
  // Waits for the change to be saved: a reload before would drop it.
  const saved = page.waitForResponse(
    (response) => response.request().method() === "PATCH" && response.url().endsWith(`/api/tasks/${task.id}`),
  );
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("done");
  expect((await saved).ok()).toBe(true);

  // The rule runs after the change (from the queue), one action after the other: the task shows its result once
  // both have run (a reload between them shows the first only).
  await expect(async () => {
    await savesFinished(page);
    await page.reload();
    await expect(page.getByRole("combobox", { name: "Assignee", exact: true })).toHaveValue(reviewer.userId, {
      timeout: 2_000,
    });
    await expect(page.getByRole("combobox", { name: "Priority", exact: true })).toHaveValue("high", {
      timeout: 2_000,
    });
  }).toPass({ timeout: 20_000 });

  await openAutomations(page, project);
  const run = page.getByRole("list", { name: "Recent runs" }).getByRole("listitem").filter({ hasText: ruleName });
  await expect(run).toHaveCount(1);
  await expect(run).toContainText("Succeeded");
});

test("refuses a rule that assigns someone who has left the project", async ({ page, app, api, people, unique }) => {
  const ruleName = unique("E2E assign leaver");
  const project = await api.createProject({ name: unique("E2E automations") });
  const leaver = await people.create();
  await api.addMember(project.id, leaver.email, "editor");

  await openAutomations(page, project);
  await page.getByRole("button", { name: "Add rule" }).click();
  const dialog = page.getByRole("dialog", { name: "Add rule" });
  await dialog.getByLabel("Rule name").fill(ruleName);
  await dialog.getByRole("button", { name: "Add action" }).click();
  await dialog.getByRole("combobox", { name: "Action", exact: true }).selectOption({ label: "Set assignee" });
  await dialog.getByRole("combobox", { name: "Assignee", exact: true }).selectOption({ label: leaver.name });
  // They leave the project while the rule is being written.
  const removed = await page.request.delete(`/api/projects/${project.id}/members/${leaver.userId}`);
  expect(removed.ok(), await removed.text()).toBe(true);
  await dialog.getByRole("button", { name: "Save" }).click();

  await app.expectToast("Choose the assignee from the project's members.");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await savesFinished(page);
  await page.reload();
  await expect(page.getByText("No rules yet.")).toBeVisible();
  await expect(page.getByText(ruleName)).toHaveCount(0);
});
