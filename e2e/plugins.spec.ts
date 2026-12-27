import { expect, test } from "./support/fixtures";

test("shows plugins and invokes the sample plugin route", async ({ page, app, projectPage: project }) => {
  // Plugins are a tab of the project's settings.
  await app.nav("Settings").click();
  await page.getByRole("button", { name: "Plugins", exact: true }).click();

  await expect(page.getByText("Plugin Catalog")).toBeVisible();
  await expect(page.getByText("ProjectFlare Demo Plugin").first()).toBeVisible();

  await page.getByRole("button", { name: "Run status" }).click();

  await expect(page.getByRole("region", { name: "Route result" })).toContainText("projectflare-demo-plugin");
  await expect(page.getByRole("region", { name: "Route result" })).toContainText(project.id);

  await page.getByRole("button", { name: "Disable" }).click();
  await expect(page.getByRole("button", { name: "Enable" })).toBeVisible();
  await page.getByRole("button", { name: "Enable" }).click();
  await expect(page.getByRole("button", { name: "Disable" })).toBeVisible();
});
