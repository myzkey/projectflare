import { type FullConfig, request } from "@playwright/test";
import { demoWorkspaceId } from "./api";

/**
 * Runs once, after the server is up: the demo organization has finished the owner's first-run walk-through, so the
 * app opens on its pages instead of the setup wizard. Doing it again changes nothing.
 */
export default async function globalSetup(config: FullConfig) {
  const context = await request.newContext({ baseURL: config.projects[0]?.use.baseURL });
  const response = await context.post(`/api/workspaces/${demoWorkspaceId}/onboarding/complete`, { data: {} });
  if (!response.ok())
    throw new Error(`Completing the onboarding failed: ${response.status()} ${await response.text()}`);
  await context.dispose();
}
