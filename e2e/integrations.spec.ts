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

  await expect(page.getByText(endpointName)).toBeVisible();
  await expect(page.getByText(/New token:/)).toBeVisible();

  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await page.getByLabel("Channel name").fill(channelName);
  await page.getByLabel("Target URL").fill("https://hooks.slack.com/services/T000/B000/XXXX");
  await page.getByRole("button", { name: "Add channel" }).click();

  await expect(page.getByText(channelName)).toBeVisible();
  await expect(page.getByRole("list", { name: "Channels" }).getByRole("listitem", { name: channelName })).toContainText(
    "slack",
  );
});
