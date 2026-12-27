import type { APIRequestContext, Page } from "@playwright/test";
import { demoWorkspaceId } from "./api";
import { expect, test as base } from "./fixtures";

/** The header Cloudflare Access adds; the e2e server trusts it (ACCESS_TRUST_HEADERS, scripts/e2e/server.ts). */
const identityHeader = "CF-Access-Authenticated-User-Email";

/** Someone other than you: a member of the demo organization that only this test knows. */
type Person = {
  userId: string;
  email: string;
  /** Their display name: the part of the email before the @, until they change it. */
  name: string;
  /** The REST API as this person. */
  request: APIRequestContext;
  /** Makes `page` act as this person from its next request on (sign in, pages and API). */
  actAs(page: Page): Promise<void>;
};

type PeopleFixtures = {
  /** `people.create()`: invites a new person into the demo organization and signs them in. */
  people: { create(): Promise<Person> };
};

/**
 * The fixtures' `test` with people besides you, for flows between two people (a mention, a notification) or that
 * change something of your own that other tests read (your display name). Each person is new, so their inbox,
 * profile and tokens hold only what the test made.
 */
export const test = base.extend<PeopleFixtures>({
  people: async ({ playwright, api, baseURL, unique }, use) => {
    const contexts: APIRequestContext[] = [];
    await use({
      async create() {
        const name = unique("e2e-person").replace(" ", "-");
        const email = `${name}@example.com`;
        await api.post(`/api/workspaces/${demoWorkspaceId}/invitations`, { email, role: "member" });
        const request = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { [identityHeader]: email } });
        contexts.push(request);
        // The first request signs them in, which accepts the invitation.
        const response = await request.get("/api/me");
        expect(response.ok(), `GET /api/me as ${email} → ${response.status()}`).toBe(true);
        const me = (await response.json()) as { id: string; name: string };
        // Past the welcome a new member sees first, so pages open without it.
        const welcomed = await request.post(`/api/workspaces/${demoWorkspaceId}/onboarding/welcome`, { data: {} });
        expect(welcomed.ok(), `welcome as ${email} → ${welcomed.status()}`).toBe(true);
        return {
          userId: me.id,
          email,
          name: me.name,
          request,
          actAs: (page) => page.setExtraHTTPHeaders({ [identityHeader]: email }),
        };
      },
    });
    await Promise.all(contexts.map((context) => context.dispose()));
  },
});

export { expect };
