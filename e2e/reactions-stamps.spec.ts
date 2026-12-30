import { randomBytes } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import { savesFinished } from "./support/app";
import { expect, test } from "./support/people";
import { openTask } from "./support/task-detail";

/**
 * Reactions to comments and the organization's stamps (#289), end to end: an emoji reaction given and taken back
 * next to someone else's, and a stamp added in the settings, given as a reaction, written in a comment (picked from
 * the suggestions) and shown there as its image, then deleted with its reactions.
 */

/** A real 1×1 PNG: the stamp's image must load in the browser, not only pass the upload's type check. */
const onePixelPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

/** Whether an image has loaded (a broken one has no width). */
async function expectLoaded(image: Locator) {
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);
}

function commentCard(page: Page, text: string) {
  return page.getByRole("region", { name: "Activity" }).getByRole("article").filter({ hasText: text });
}

test("an emoji reaction is given next to someone else's, counted, named and taken back", async ({
  page,
  app,
  api,
  people,
  unique,
}) => {
  const other = await people.create();
  const project = await api.createProject({ name: unique("E2E reactions") });
  await api.addMember(project.id, other.email, "editor");
  const task = await api.createTask(project.id, { title: unique("E2E reacted") });
  const text = unique("E2E comment to react to");
  const comment = await api.post<{ id: string }>(`/api/tasks/${task.id}/comments`, { body: text });
  const given = await other.request.put(`/api/tasks/${task.id}/comments/${comment.id}/reactions/rocket`);
  expect(given.ok(), await given.text()).toBe(true);

  await openTask(page, app, project, task);
  const card = commentCard(page, text);
  const reactions = card.getByRole("group", { name: "Reactions" });
  await expect(reactions.getByRole("button", { name: `${other.name} reacted with 🚀 (1)` })).toHaveAttribute(
    "aria-pressed",
    "false",
  );

  // Joining their reaction by clicking it: two, you first.
  await reactions.getByRole("button", { name: /reacted with 🚀/ }).click();
  const both = reactions.getByRole("button", { name: `You and ${other.name} reacted with 🚀 (2)` });
  await expect(both).toHaveAttribute("aria-pressed", "true");

  // A new one from the picker, and one found by searching.
  await reactions.getByRole("button", { name: "Add reaction" }).click();
  await page.getByRole("dialog", { name: "Add reaction" }).getByRole("button", { name: "Heart" }).click();
  await expect(reactions.getByRole("button", { name: "You reacted with ❤️ (1)" })).toBeVisible();
  await reactions.getByRole("button", { name: "Add reaction" }).click();
  const picker = page.getByRole("dialog", { name: "Add reaction" });
  await picker.getByRole("searchbox", { name: "Search emoji" }).fill("cat");
  await picker.getByRole("button", { name: "cat", exact: true }).click();
  await expect(reactions.getByRole("button", { name: "You reacted with 🐈 (1)" })).toBeVisible();

  // Saved: after a reload they are still there, and taking yours back leaves theirs.
  await savesFinished(page);
  await page.reload();
  await expect(both).toBeVisible();
  await both.click();
  await expect(reactions.getByRole("button", { name: `${other.name} reacted with 🚀 (1)` })).toBeVisible();
  await reactions.getByRole("button", { name: "You reacted with ❤️ (1)" }).click();
  await expect(reactions.getByRole("button", { name: /reacted with ❤️/ })).toHaveCount(0);
  await savesFinished(page);
  await page.reload();
  await expect(reactions.getByRole("button", { name: `${other.name} reacted with 🚀 (1)` })).toBeVisible();
  await expect(reactions.getByRole("button", { name: /reacted with ❤️/ })).toHaveCount(0);
});

test("a stamp is added, given as a reaction, written in a comment from the suggestions, and deleted", async ({
  page,
  app,
  api,
  unique,
}) => {
  const name = `e2e-${randomBytes(4).toString("hex")}`;
  const label = `:${name}:`;
  const project = await api.createProject({ name: unique("E2E stamps") });
  const task = await api.createTask(project.id, { title: unique("E2E stamped") });
  const text = unique("E2E comment for a stamp");
  await api.post(`/api/tasks/${task.id}/comments`, { body: text });

  // Added in the organization's settings, named in the box.
  await page.goto("/settings?tab=emoji");
  await page.getByRole("textbox", { name: "Name" }).fill(name);
  await page
    .locator('input[type="file"][aria-label="Upload image (PNG, GIF, WebP or JPEG, up to 256 KB)"]')
    .setInputFiles({ name: "stamp.png", mimeType: "image/png", buffer: onePixelPng });
  await app.expectToast(`Added ${label}`);
  const row = page.getByRole("list", { name: "Stamps" }).getByRole("listitem", { name: label });

  try {
    // Its image is decoration there (the row is named by the stamp): found as an element.
    await expectLoaded(row.locator("img"));
    // Given as a reaction from the picker, after the quick set, and found by searching its name.
    await openTask(page, app, project, task);
    const card = commentCard(page, text);
    const reactions = card.getByRole("group", { name: "Reactions" });
    await reactions.getByRole("button", { name: "Add reaction" }).click();
    const picker = page.getByRole("dialog", { name: "Add reaction" });
    await picker.getByRole("searchbox", { name: "Search emoji" }).fill(`:${name.slice(0, 7)}`);
    await picker.getByRole("button", { name: label }).click();
    const stampReaction = reactions.getByRole("button", { name: `You reacted with ${label} (1)` });
    await expect(stampReaction).toHaveAttribute("aria-pressed", "true");
    await expectLoaded(stampReaction.locator("img"));

    // Written in a comment: `:` and part of its name suggest it; choosing it writes its name, shown as its image.
    const box = page.getByRole("textbox", { name: "Write a comment" });
    await box.click();
    await box.pressSequentially(`Shipped ${`:${name.slice(0, 7)}`}`);
    const suggestions = page.getByRole("listbox", { name: "Emoji" });
    await suggestions.getByRole("option", { name: label }).click();
    await expect(box).toContainText(`Shipped ${label}`);
    await page.getByRole("button", { name: "Send comment" }).click();
    const written = commentCard(page, "Shipped");
    await expectLoaded(written.getByRole("img", { name: label }));
    // Saved as its name, not as an image.
    const comments = await api.get<{ body: string }[] | { items: { body: string }[] }>(
      `/api/tasks/${task.id}/comments`,
    );
    const bodies = (Array.isArray(comments) ? comments : comments.items).map((comment) => comment.body);
    expect(bodies.some((body) => body.startsWith(`Shipped ${label}`))).toBe(true);
  } finally {
    // Deleted in the settings (its reactions go with it): the organization's list is left as it was.
    await savesFinished(page);
    await page.goto("/settings?tab=emoji");
    page.once("dialog", (dialog) => void dialog.accept());
    await row.getByRole("button", { name: `Delete: ${label}` }).click();
    await app.expectToast(`Deleted ${label}`);
    await expect(row).toHaveCount(0);
  }

  // The reaction went with it, and the comment shows its name as written.
  await openTask(page, app, project, task);
  await expect(commentCard(page, text).getByRole("button", { name: new RegExp(`reacted with ${label}`) })).toHaveCount(
    0,
  );
  await expect(commentCard(page, "Shipped")).toContainText(label);
  await expect(commentCard(page, "Shipped").getByRole("img", { name: label })).toHaveCount(0);
});
