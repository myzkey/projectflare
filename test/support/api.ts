/**
 * Requests to the Worker as a signed-in person, the way most test files send them:
 *   const api = createApi(() => env);
 *   beforeEach(async () => { db = await createTestDatabase(dialect); env = db.env; await signIn(env); });
 *   const { status, body } = await api("POST", "/api/projects/prj_a/tasks", { title: "One" }, "editor@example.com");
 * Tests sign in with the header Cloudflare Access adds (createTestDatabase trusts it: ACCESS_TRUST_HEADERS).
 */
import worker from "../../packages/cloudflare/src";
import type { Env } from "../../packages/cloudflare/src/infrastructure/cloudflare/env";

/** Who the tests sign in as by default: the first to sign in, so the organization's owner. */
export const ownerEmail = "owner@example.com";

/** The header Cloudflare Access adds to a request of someone it signed in. */
export const signedInAs = (email: string) => ({ "CF-Access-Authenticated-User-Email": email });

export type ApiInit = {
  method?: string;
  /** Sent as JSON (with its content type); none when undefined. */
  body?: unknown;
  /** Who sends it (default the owner); null for nobody signed in. */
  email?: string | null;
  /** More headers, after the others (so they can replace them). */
  headers?: Record<string, string>;
};

export type ApiResponse = { status: number; body: any };

/** Sends one request to the Worker and reads its JSON body (null when there is none). */
export async function callApi(env: Env, path: string, init: ApiInit = {}): Promise<ApiResponse> {
  const { method = "GET", body, email = ownerEmail, headers } = init;
  const response = await worker.fetch(
    new Request(`http://pf.test${path}`, {
      method,
      headers: {
        ...(email === null ? {} : signedInAs(email)),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
  );
  return { status: response.status, body: await response.json().catch(() => null) };
}

/** `api(method, path, body?, email?)` on the env `env()` returns when it is called (tests make one per test). */
export function createApi(env: () => Env) {
  return (method: string, path: string, body?: unknown, email: string | null = ownerEmail) =>
    callApi(env(), path, { method, body, email });
}

/** Signs someone in (the first to sign in makes the organization and owns it), or throws. */
export async function signIn(env: Env, email = ownerEmail) {
  if ((await callApi(env, "/api/me", { email })).status !== 200) throw new Error(`sign-in failed for ${email}`);
}
