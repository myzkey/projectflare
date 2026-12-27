import { expect, test } from "./support/fixtures";

test("sets up a recurring task from a template on a phone-width screen", async ({ page, app, api, unique }) => {
  const templateName = unique("E2E recurring");
  // A project of its own: the recurring tasks list shows only this test's.
  const project = await api.createProject({ name: unique("E2E recurrence") });
  await page.setViewportSize({ width: 390, height: 844 });

  await app.gotoProjectPage(project, "settings?tab=templates");
  await page.getByRole("button", { name: "Add template" }).click();
  const templateDialog = page.getByRole("dialog", { name: "New template" });
  await templateDialog.getByLabel("Template name").fill(templateName);
  await templateDialog.getByRole("button", { name: "Save" }).click();
  await expect(templateDialog).toBeHidden();

  await app.gotoProjectPage(project, "settings?tab=recurrences");
  await page.getByRole("button", { name: "Add recurring task" }).click();
  const dialog = page.getByRole("dialog", { name: "New recurring task" });
  await dialog.getByRole("combobox", { name: "Template", exact: true }).selectOption({ label: templateName });
  await dialog.getByRole("combobox", { name: "Repeats", exact: true }).selectOption("monthly");
  await dialog.getByRole("combobox", { name: "Day of the month", exact: true }).selectOption("weekday");
  await dialog.getByRole("combobox", { name: "Occurrence in the month", exact: true }).selectOption("-1");
  await dialog.getByRole("combobox", { name: "Weekday", exact: true }).selectOption("5");
  await expect(dialog.getByRole("group", { name: "Next 5 dates" }).getByText(/Fri/)).toHaveCount(5);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();

  const row = page.getByText(templateName, { exact: true }).locator("xpath=ancestor::*[.//button][1]");
  await expect(page.getByText("Monthly on the last Friday").first()).toBeVisible();
  await row.getByRole("button", { name: `Pause ${templateName}` }).click();
  await expect(row.getByText("Paused")).toBeVisible();
  await row.getByRole("button", { name: `Resume ${templateName}` }).click();
  await expect(row.getByText(/Next: /)).toBeVisible();
});
