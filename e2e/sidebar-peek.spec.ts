import type { Page } from "@playwright/test";
import { expect, test } from "./support/fixtures";

// The sidebar's icon rail peeks open under the mouse (AppShell, docs/design.md "Responsive"): the whole sidebar over
// the page, which does not move.

/** The width of the name "My tasks" in the sidebar: about 1px while it is kept for screen readers only. */
async function labelWidth(page: Page) {
  const label = page.getByRole("navigation", { name: "App navigation" }).getByText("My tasks", { exact: true });
  return (await label.boundingBox())?.width ?? 0;
}

async function mainLeft(page: Page) {
  return (await page.getByRole("main").boundingBox())?.x ?? Number.NaN;
}

test("the tablet rail opens on hover over the page and closes when the mouse leaves", async ({
  page,
  projectPage: _project,
}) => {
  await page.setViewportSize({ width: 950, height: 900 });
  const sidebar = page.locator("aside");
  await expect.poll(async () => (await sidebar.boundingBox())?.width).toBe(64);
  expect(await labelWidth(page)).toBeLessThan(2);
  const left = await mainLeft(page);

  await sidebar.hover({ position: { x: 32, y: 300 } });
  await expect.poll(() => labelWidth(page)).toBeGreaterThan(30);
  await expect.poll(async () => (await sidebar.boundingBox())?.width).toBeCloseTo(248, 0);
  // The page stays where it is: the sidebar is over it.
  expect(await mainLeft(page)).toBe(left);

  await page.mouse.move(700, 450);
  await expect.poll(() => labelWidth(page)).toBeLessThan(2);
  await expect.poll(async () => (await sidebar.boundingBox())?.width).toBe(64);
  expect(await mainLeft(page)).toBe(left);
});

test("the shrunk desktop sidebar opens on hover and Escape closes it", async ({ page, projectPage: _project }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  const sidebar = page.locator("aside");
  await expect.poll(async () => (await sidebar.boundingBox())?.width).toBe(64);
  await page.mouse.move(700, 450);
  const left = await mainLeft(page);

  await sidebar.hover({ position: { x: 32, y: 300 } });
  await expect.poll(() => labelWidth(page)).toBeGreaterThan(30);
  expect(await mainLeft(page)).toBe(left);

  await page.keyboard.press("Escape");
  await expect.poll(() => labelWidth(page)).toBeLessThan(2);

  // The toggle still widens it for good.
  await page.mouse.move(700, 450);
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  await expect.poll(async () => (await sidebar.boundingBox())?.width).toBeCloseTo(248, 0);
  await expect.poll(() => mainLeft(page)).toBeGreaterThan(left);
});
