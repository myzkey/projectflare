import { expect, test } from "./support/fixtures";

test("imports tasks from a CSV file, leaving out a row with an error", async ({ page, app, project, unique }) => {
  const imported = unique("CSV task");
  const broken = unique("CSV broken");
  await app.gotoProjectPage(project, "settings?tab=import");
  const csv = `件名,State,期限日\n${imported},,2026/04/01\n${broken},No such status,\n`;
  await page
    .getByLabel("Choose a CSV file")
    .and(page.locator("input"))
    .setInputFiles({ name: "import.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await expect(page.getByText("import.csv (2 rows)")).toBeVisible();
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption({ label: "State" });
  await page.getByRole("button", { name: "Check" }).click();
  await expect(page.getByText("No status “No such status”")).toBeVisible();
  await page.getByRole("button", { name: "Import 1 task" }).click();
  await expect(page.getByText("Imported 1 task.").last()).toBeVisible();

  await app.gotoProjectPage(project, "tasks");
  await expect(page.getByRole("row").filter({ hasText: imported })).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: broken })).toHaveCount(0);
});
