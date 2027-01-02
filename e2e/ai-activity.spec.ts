import { randomUUID } from "node:crypto";
import type { APIRequestContext } from "@playwright/test";
import { demoWorkspaceId } from "./support/api";
import { expect, test } from "./support/fixtures";

/**
 * AI Activity end to end (#284, docs/ai-activity.md): an admin turns sharing on, a recording token reports a session
 * and its work through `POST /mcp` (as `projectflare activity` would), and the page shows it; the work is linked to a
 * task by hand, a task is made from it, the task's page lists it, and deleting the session removes it.
 */

/** Calls the tool a recording client calls, and gives what it stored. */
async function publish(request: APIRequestContext, token: string, args: Record<string, unknown>) {
  const response = await request.post("/mcp", {
    headers: { authorization: `Bearer ${token}`, accept: "application/json, text/event-stream" },
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "projectflare.ai_activity.publish", arguments: args },
    },
  });
  expect(response.ok(), await response.text()).toBe(true);
  const { result } = await response.json();
  expect(result.isError, JSON.stringify(result)).toBeFalsy();
  return result.structuredContent;
}

test("shares a Claude Code session, links its work to tasks, and deletes it", async ({
  page,
  app,
  api,
  request,
  unique,
}) => {
  // A project of its own: sharing and deleting stay inside it.
  const project = await api.createProject({ name: unique("E2E agents") });
  const task = await api.createTask(project.id, { title: unique("E2E linked") });
  const taskName = `${task.taskKey} ${task.title}`;
  const sessionTitle = unique("E2E session");
  const workTitle = unique("E2E work");

  // Sharing starts off; a project admin turns it on.
  await app.gotoProjectPage(project, "ai-activity");
  await expect(page.getByText("This project does not accept AI activity.")).toBeVisible();
  await page.getByRole("switch", { name: "Share AI activity" }).click();
  await app.expectToast("AI activity sharing is on.");

  // A recording token for this project, then a session's state and one piece of work, as the CLI reports them.
  const { token } = await api.post<{ token: string }>(`/api/workspaces/${demoWorkspaceId}/api-tokens`, {
    name: unique("E2E recorder"),
    purpose: "ai_activity",
    projectIds: [project.id],
  });
  const now = Math.floor(Date.now() / 1000) * 1000;
  const at = (minutes: number) => new Date(now + minutes * 60_000).toISOString();
  const session = {
    clientSessionId: randomUUID(),
    tool: "claude_code",
    title: sessionTitle,
    startedAt: at(-60),
  };
  expect(
    await publish(request, token, {
      schemaVersion: 1,
      projectId: project.id,
      session: { ...session, state: "active", sequence: 1 },
    }),
  ).toMatchObject({ applied: true });
  expect(
    await publish(request, token, {
      schemaVersion: 1,
      projectId: project.id,
      session: { ...session, state: "idle", sequence: 2 },
      activity: {
        clientActivityId: randomUUID(),
        startedAt: at(-40),
        endedAt: at(-5),
        title: workTitle,
        summary: "Added the **login** checks.",
        outcome: "Tests pass",
        kind: "implementation",
      },
    }),
  ).toMatchObject({ applied: true, activity: "stored" });

  // The page shows the session and its work.
  await page.reload();
  const card = page.getByRole("article").filter({ hasText: sessionTitle });
  await expect(card).toContainText("Waiting");
  await card.getByRole("button", { name: "Show activities" }).click();
  const work = card.getByRole("listitem", { name: workTitle });
  await expect(work).toContainText("login");

  // Linked by hand to an existing task, then unlinked.
  await work.getByRole("button", { name: "Link a task" }).click();
  const picker = page.getByRole("dialog", { name: "Link a task" });
  await picker.getByRole("textbox", { name: "Search by key or title" }).fill(task.taskKey);
  await picker.getByRole("button", { name: `Link ${taskName}` }).click();
  await app.expectToast("Linked to the task.");
  await expect(work.getByRole("button", { name: taskName, exact: true })).toBeVisible();
  await work.getByRole("button", { name: `Unlink ${taskName}` }).click();
  await expect(work.getByRole("button", { name: taskName, exact: true })).toBeHidden();

  // A task made from the work, filled in from it, and linked.
  const newTitle = unique("E2E from work");
  await work.getByRole("button", { name: "Create a task from this work" }).click();
  const form = page.getByRole("form", { name: "Create a task from this work" });
  await expect(form.getByRole("textbox", { name: "Title" })).toHaveValue(workTitle);
  await expect(form.getByRole("textbox", { name: "Description" })).toHaveValue(/Added the \*\*login\*\* checks\./);
  await form.getByRole("textbox", { name: "Title" }).fill(newTitle);
  await form.getByRole("button", { name: "Create and link" }).click();
  await app.expectToast("Task created and linked.");
  const made = work.getByRole("button", { name: new RegExp(`^\\S+-\\d+ ${newTitle}$`) });
  await expect(made).toBeVisible();

  // The new task's page lists the work.
  await made.click();
  await expect(page.getByRole("heading", { name: newTitle, exact: true })).toBeVisible();
  const linked = page.getByRole("list", { name: "AI activity" });
  await expect(linked).toContainText(workTitle);
  await expect(linked).toContainText("login");

  // Deleting the session removes it and its work.
  await app.gotoProjectPage(project, "ai-activity");
  const again = page.getByRole("article").filter({ hasText: sessionTitle });
  await expect(again).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await again.getByRole("button", { name: "Delete", exact: true }).click();
  await app.expectToast("Deleted 1 session.");
  await expect(page.getByRole("article").filter({ hasText: sessionTitle })).toHaveCount(0);
  await expect(page.getByText("No AI activity reported yet.")).toBeVisible();
});

test("says a session was deleted when the list is read again before the sharing setting", async ({
  page,
  app,
  api,
  request,
  unique,
}) => {
  const project = await api.createProject({ name: unique("E2E agents") });
  await api.put(`/api/projects/${project.id}/ai-activity/settings`, { enabled: true });
  const { token } = await api.post<{ token: string }>(`/api/workspaces/${demoWorkspaceId}/api-tokens`, {
    name: unique("E2E recorder"),
    purpose: "ai_activity",
    projectIds: [project.id],
  });
  const sessionTitle = unique("E2E session");
  await publish(request, token, {
    schemaVersion: 1,
    projectId: project.id,
    session: {
      clientSessionId: randomUUID(),
      tool: "claude_code",
      title: sessionTitle,
      startedAt: new Date(Date.now() - 3_600_000).toISOString(),
      state: "active",
      sequence: 1,
    },
  });

  await app.gotoProjectPage(project, "ai-activity");
  const card = page.getByRole("article").filter({ hasText: sessionTitle });
  await expect(card).toBeVisible();
  // After the delete both are read again. The list comes first here, so the session (and its Delete button) is gone
  // from the page while the delete still waits for the setting: the notice must show all the same.
  await page.route("**/ai-activity/settings", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  page.once("dialog", (dialog) => void dialog.accept());
  await card.getByRole("button", { name: "Delete", exact: true }).click();
  await app.expectToast("Deleted 1 session.");
  await expect(card).toHaveCount(0);
});
