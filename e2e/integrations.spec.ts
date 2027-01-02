import { expect, test } from "./support/fixtures";

test("creates a generic webhook endpoint and a Slack channel", async ({ page, app, api, unique }) => {
  const endpointName = unique("E2E intake");
  const channelName = unique("E2E Slack");
  // A project of its own: the channel would otherwise be sent every change other tests make to the demo project.
  const project = await api.createProject({ name: unique("E2E integrations") });
  await app.openProject(project);

  // Integrations are a tab of the project's settings.
  await app.nav("Settings").click();
  await page.getByRole("button", { name: "Integrations", exact: true }).click();
  await page.getByRole("button", { name: "Webhooks", exact: true }).click();
  await page.getByLabel("Endpoint name").fill(endpointName);
  await page.getByLabel("Source").fill("playwright");
  await page.getByRole("button", { name: "Create endpoint" }).click();

  await expect(page.getByRole("list", { name: "Endpoints" }).getByText(endpointName)).toBeVisible();
  // The token is given once, so it stays on the page (not in a notice that goes by itself) until it is dismissed.
  await expect(page.getByText(`New token: ${endpointName}`)).toBeVisible();
  await expect(page.getByText("this token is not shown again")).toBeVisible();
  await page.getByRole("button", { name: "Copy", exact: true }).click();
  await app.expectToast("Copied.");
  const token = await page.evaluate(() => navigator.clipboard.readText());
  expect(token.length).toBeGreaterThan(20);
  // The notice goes, and the token is still there to read.
  await app.toast.getByRole("button", { name: "Dismiss" }).click();
  await expect(app.toast).toBeHidden();
  await expect(page.getByText(token, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Dismiss", exact: true }).click();
  await expect(page.getByText(token, { exact: true })).toBeHidden();

  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await page.getByLabel("Channel name").fill(channelName);
  await page.getByLabel("Target URL").fill("https://hooks.slack.com/services/T000/B000/XXXX");
  await page.getByRole("button", { name: "Add channel" }).click();

  await expect(page.getByText(channelName)).toBeVisible();
  await expect(page.getByRole("list", { name: "Channels" }).getByRole("listitem", { name: channelName })).toContainText(
    "slack",
  );
});
