import type { APIRequestContext } from "@playwright/test";
import { demoWorkspaceId } from "./support/api";
import { expect, test } from "./support/people";
import { savesFinished } from "./support/app";

/** Turns the instance read-only, or active again (PUT /api/system/state, for the installation's admins). */
async function setInstanceState(request: APIRequestContext, state: "read_only" | "active") {
  const response = await request.put("/api/system/state", { data: { state, reason: "E2E" } });
  expect(response.ok(), `PUT /api/system/state → ${response.status()} ${await response.text()}`).toBe(true);
}

/**
 * The installation as its admins see it. These tests change what everyone sees (the instance's read-only state, the
 * organization's announcements), so they run one after another in the "instance" project, after every other spec
 * (playwright.config.ts), and each puts back what it changed.
 */
test.describe.configure({ mode: "serial" });

test("shows the running version in the organization's System tab", async ({ page }) => {
  await page.goto("/settings?tab=system");
  await expect(page.getByRole("heading", { name: "System update" })).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Current version");
  await expect(page.getByRole("main")).toContainText("dev");
});

test("shows an admin the diagnostics before they are copied, with states and counts only", async ({ page }) => {
  await page.goto("/settings?tab=system");
  await page.getByRole("button", { name: "Show diagnostics" }).click();
  const preview = page.getByRole("region", { name: "What will be copied" });
  await expect(preview).toContainText('"telemetry": "none"');
  await expect(preview).toContainText('"ready": true');
  await expect(preview).not.toContainText("@");
  await expect(preview).not.toContainText("http");
  await expect(page.getByRole("button", { name: "Copy diagnostics" })).toBeVisible();
});

test("a read-only instance refuses changes with a message and still shows everything", async ({
  page,
  request,
  api,
  app,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E read-only") });
  const task = await api.createTask(project.id, { title: unique("E2E frozen") });
  const status = page.getByRole("combobox", { name: "Status", exact: true });

  await setInstanceState(request, "read_only");
  try {
    // Reading still works.
    await app.gotoProjectPage(project, `tasks/${task.taskKey}`);
    await expect(page.getByRole("heading", { name: task.title, exact: true })).toBeVisible();
    await app.nav("Tasks").click();
    await expect(page.getByRole("row").filter({ hasText: task.title })).toBeVisible();

    await page.getByRole("link", { name: task.title }).click();
    await status.selectOption("done");
    await app.expectToast("ProjectFlare is read-only for now, so nothing can be changed. Try again later.");
    await savesFinished(page);
    await page.reload();
    await expect(status).toHaveValue("todo");
  } finally {
    await setInstanceState(request, "active");
  }

  // Active again: the same change is saved.
  await page.reload();
  const saved = page.waitForResponse(
    (response) => response.request().method() === "PATCH" && response.url().endsWith(`/api/tasks/${task.id}`),
  );
  await status.selectOption("done");
  expect((await saved).ok()).toBe(true);
  await savesFinished(page);
  await page.reload();
  await expect(status).toHaveValue("done");
});

test("an announcement reaches the organization's members, who read it", async ({
  page,
  request,
  api,
  people,
  unique,
}) => {
  const title = unique("E2E announcement");
  const member = await people.create();
  const announcements = page.getByRole("list", { name: "Announcements" });
  const entry = announcements.getByRole("listitem").filter({ hasText: title });

  await page.goto("/inbox?tab=announcements");
  await page.getByRole("button", { name: "Write an announcement" }).click();
  const dialog = page.getByRole("dialog", { name: "Write an announcement" });
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Post" }).click();
  await expect(dialog).toBeHidden();
  await expect(entry).toBeVisible();

  try {
    await member.actAs(page);
    await savesFinished(page);
    await page.reload();
    await expect(entry).toBeVisible();
    await expect(entry.getByRole("button", { name: "Mark as read" })).toBeVisible();
    // Only admins delete announcements.
    await expect(entry.getByRole("button", { name: "Delete" })).toHaveCount(0);
    await entry.getByRole("button", { name: "Mark as read" }).click();
    await expect(entry.getByRole("button", { name: "Mark as read" })).toHaveCount(0);
    await savesFinished(page);
    await page.reload();
    await expect(entry).toBeVisible();
    await expect(entry.getByRole("button", { name: "Mark as read" })).toHaveCount(0);

    // Its author (an admin) deletes it, for everyone.
    await page.setExtraHTTPHeaders({});
    await page.reload();
    await entry.getByRole("button", { name: "Delete" }).click();
    await expect(entry).toContainText("Delete this announcement?");
    // The confirmation's button comes before the entry's own actions.
    await entry.getByRole("button", { name: "Delete" }).first().click();
    await expect(entry).toBeHidden();
    await savesFinished(page);
    await page.reload();
    await expect(announcements.or(page.getByText("No announcements yet."))).toBeVisible();
    await expect(entry).toBeHidden();
  } finally {
    // The organization's list is everyone's: never leave the announcement behind.
    const { items } = await api.get<{ items: { id: string; title: string }[] }>(
      `/api/workspaces/${demoWorkspaceId}/announcements`,
    );
    const left = items.find((item) => item.title === title);
    if (left) await request.delete(`/api/workspaces/${demoWorkspaceId}/announcements/${left.id}`);
  }
});
