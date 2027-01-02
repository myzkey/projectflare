import { beforeEach, describe, expect, it } from "vitest";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { notificationPayloadFor } from "../packages/cloudflare/src/infrastructure/cloudflare/notifications/delivery";
import { createTestDatabase } from "./support/databases";

// Tests run as `wrangler dev` does: AUTH_MODE "development" signs in a local user without Cloudflare Access, on a
// fresh local D1.
let env: Env;
beforeEach(async () => {
  env = { ...(await createTestDatabase("d1")).env, AUTH_MODE: "development" } as Env;
});

async function readJson(response: Response) {
  return response.json() as Promise<Record<string, unknown>>;
}

describe("ProjectFlare worker", () => {
  it("returns health status", async () => {
    const response = await worker.fetch(new Request("http://localhost/api/health"), env);

    expect(response.status).toBe(200);
    await expect(readJson(response)).resolves.toMatchObject({
      ok: true,
      service: "projectflare",
    });
  });

  it("says how to build the web app when it is not there", async () => {
    // The test env has no ASSETS binding: the built single-page app is missing.
    const response = await worker.fetch(new Request("http://localhost/"), env);
    const html = await response.text();

    expect(response.status).toBe(503);
    expect(response.headers.get("content-type")).toContain("text/html");
    expect(html).toContain("ProjectFlare");
    expect(html).toContain("pnpm build");
  });

  it("answers 503 database_required without a database, and its health still answers", async () => {
    const bare = { AUTH_MODE: "development" } as Env;
    for (const path of ["/api/workspaces", "/api/projects", "/api/me"]) {
      const response = await worker.fetch(new Request(`http://localhost${path}`), bare);
      expect(response.status).toBe(503);
      await expect(readJson(response)).resolves.toEqual({ error: "database_required" });
    }
    const webhook = await worker.fetch(
      new Request("http://localhost/api/webhooks/generic/prj_launch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Webhook smoke task" }),
      }),
      bare,
    );
    expect(webhook.status).toBe(503);
    await expect(readJson(webhook)).resolves.toEqual({ error: "database_required" });
    const health = await worker.fetch(new Request("http://localhost/api/health"), bare);
    expect(health.status).toBe(200);
    await expect(readJson(health)).resolves.toMatchObject({ ok: true, service: "projectflare" });
  });

  it("exposes plugin catalog and installed plugins", async () => {
    const catalog = (await worker
      .fetch(new Request("http://localhost/api/plugins/catalog"), env)
      .then((response) => response.json())) as Array<Record<string, unknown>>;
    const installed = (await worker
      .fetch(new Request("http://localhost/api/workspaces/ws_demo/plugins"), env)
      .then((response) => response.json())) as Array<Record<string, unknown>>;

    expect(catalog).toContainEqual(expect.objectContaining({ id: "projectflare-demo-plugin" }));
    expect(installed).toContainEqual(
      expect.objectContaining({
        pluginId: "projectflare-demo-plugin",
        descriptor: expect.objectContaining({ name: "ProjectFlare Demo Plugin" }),
      }),
    );
  });

  it("invokes installed plugin routes", async () => {
    const response = await worker.fetch(
      new Request("http://localhost/api/workspaces/ws_demo/plugins/projectflare-demo-plugin/routes/status", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ping: true }),
      }),
      env,
    );
    const body = await readJson(response);

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      plugin: {
        id: "projectflare-demo-plugin",
        enabled: true,
      },
      workspaceId: "ws_demo",
      input: { ping: true },
    });
  });

  it("returns plugin route errors for missing routes", async () => {
    const response = await worker.fetch(
      new Request("http://localhost/api/workspaces/ws_demo/plugins/projectflare-demo-plugin/routes/missing", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ping: true }),
      }),
      env,
    );

    expect(response.status).toBe(404);
    await expect(readJson(response)).resolves.toMatchObject({ error: "plugin_route_not_found" });
  });

  it("refuses a generic webhook URL that names no endpoint", async () => {
    const response = await worker.fetch(
      new Request("http://localhost/api/webhooks/generic/prj_launch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: "Webhook smoke task", source: "vitest", priority: "urgent" }),
      }),
      env,
    );

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toMatchObject({ error: "invalid_webhook_token" });
  });

  it("refuses API requests without Cloudflare Access outside development mode", async () => {
    const response = await worker.fetch(new Request("http://localhost/api/projects"), { ACCESS_TRUST_HEADERS: "true" });

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toMatchObject({ error: "unauthenticated" });
  });

  it("lets nobody in, even with the Access header, until Access is configured", async () => {
    // A Worker fresh from the deploy button is reachable without Access: the header could be forged.
    const response = await worker.fetch(
      new Request("http://localhost/api/me", { headers: { "CF-Access-Authenticated-User-Email": "a@example.com" } }),
      {},
    );

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toMatchObject({ error: "access_not_configured" });
    const health = await worker.fetch(new Request("http://localhost/api/health"), {});
    await expect(readJson(health)).resolves.toMatchObject({ access: "unconfigured" });
  });

  it("accepts the Access header when trusting it is configured", async () => {
    const response = await worker.fetch(
      new Request("http://localhost/api/me", { headers: { "CF-Access-Authenticated-User-Email": "a@example.com" } }),
      { ...(await createTestDatabase("d1")).env, ACCESS_TRUST_HEADERS: "true" },
    );

    expect(response.status).toBe(200);
    await expect(readJson(response)).resolves.toMatchObject({ email: "a@example.com" });
  });

  it("ignores the forgeable Access header once JWT verification is configured", async () => {
    const response = await worker.fetch(
      new Request("http://localhost/api/me", { headers: { "CF-Access-Authenticated-User-Email": "a@example.com" } }),
      { ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com", ACCESS_AUD: "aud" },
    );

    expect(response.status).toBe(401);
  });

  it("refuses GitHub webhooks outside development mode until a secret is configured", async () => {
    const response = await worker.fetch(
      new Request("http://localhost/api/github/webhook", {
        method: "POST",
        headers: { "content-type": "application/json", "x-github-event": "issues" },
        body: JSON.stringify({ action: "opened" }),
      }),
      {},
    );

    expect(response.status).toBe(503);
    await expect(readJson(response)).resolves.toMatchObject({ error: "github_webhook_secret_not_configured" });
  });

  it("uploads and serves task media", async () => {
    const form = new FormData();
    form.set("file", new File([new Uint8Array([137, 80, 78, 71])], "diagram.png", { type: "image/png" }));

    const uploadResponse = await worker.fetch(
      new Request("http://localhost/api/tasks/tsk_ui/attachments", {
        method: "POST",
        body: form,
      }),
      env,
    );
    const attachment = await readJson(uploadResponse);

    expect(uploadResponse.status).toBe(201);
    expect(attachment).toMatchObject({
      filename: "diagram.png",
      contentType: "image/png",
      attachableType: "task",
      attachableId: "tsk_ui",
    });

    const listResponse = await worker.fetch(new Request("http://localhost/api/tasks/tsk_ui/attachments"), env);
    await expect(listResponse.json()).resolves.toContainEqual(expect.objectContaining({ id: attachment.id }));

    const contentResponse = await worker.fetch(
      new Request(`http://localhost/api/attachments/${attachment.id}/content`),
      env,
    );
    expect(contentResponse.status).toBe(200);
    expect(contentResponse.headers.get("content-type")).toBe("image/png");
    expect(await contentResponse.arrayBuffer()).toHaveProperty("byteLength", 4);

    const videoForm = new FormData();
    videoForm.set(
      "file",
      new File([new TextEncoder().encode("\0\0\0\x18ftypisom")], "clip.mp4", { type: "video/mp4" }),
    );

    const videoResponse = await worker.fetch(
      new Request("http://localhost/api/tasks/tsk_ui/attachments", {
        method: "POST",
        body: videoForm,
      }),
      env,
    );
    const video = await readJson(videoResponse);

    expect(videoResponse.status).toBe(201);
    expect(video).toMatchObject({
      filename: "clip.mp4",
      contentType: "video/mp4",
      markdown: expect.stringContaining("[clip.mp4]"),
    });
  });

  it("accepts a GitHub webhook payload without a configured secret", async () => {
    const response = await worker.fetch(
      new Request("http://localhost/api/github/webhook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-github-event": "issues",
          "x-github-delivery": "vitest-delivery",
        },
        body: JSON.stringify({
          action: "opened",
          repository: {
            full_name: "example/projectflare",
            owner: { login: "example" },
            name: "projectflare",
          },
          issue: {
            number: 123,
            title: "Webhook issue",
            html_url: "https://github.com/example/projectflare/issues/123",
            state: "open",
          },
        }),
      }),
      env,
    );
    const body = await readJson(response);

    expect(response.status).toBe(202);
    expect(body).toMatchObject({
      accepted: true,
      queued: false,
      repositoryFullName: "example/projectflare",
      signatureVerified: false,
    });
  });

  it("rejects GitHub webhooks with an invalid signature when a secret is configured", async () => {
    const response = await worker.fetch(
      new Request("http://localhost/api/github/webhook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-github-event": "issues",
          "x-hub-signature-256": "sha256=bad",
        },
        body: JSON.stringify({ action: "opened" }),
      }),
      { ...env, AUTH_MODE: undefined, GITHUB_WEBHOOK_SECRET: "secret" },
    );

    expect(response.status).toBe(401);
    await expect(readJson(response)).resolves.toMatchObject({
      error: "invalid_github_signature",
    });
  });

  it("accepts GitHub webhooks with a valid signature", async () => {
    const secret = "secret";
    const body = JSON.stringify({
      action: "opened",
      repository: {
        full_name: "example/projectflare",
        owner: { login: "example" },
        name: "projectflare",
      },
      issue: {
        number: 124,
        title: "Signed webhook issue",
        html_url: "https://github.com/example/projectflare/issues/124",
        state: "open",
      },
    });
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
    const signature = `sha256=${[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;

    const response = await worker.fetch(
      new Request("http://localhost/api/github/webhook", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-github-event": "issues",
          "x-hub-signature-256": signature,
        },
        body,
      }),
      { ...(await createTestDatabase("d1")).env, GITHUB_WEBHOOK_SECRET: secret } as Env,
    );

    expect(response.status).toBe(202);
    await expect(readJson(response)).resolves.toMatchObject({
      accepted: true,
      signatureVerified: true,
    });
  });

  it("refuses a GitHub delivery whose signature is missing, of another kind, or of another body or secret", async () => {
    const secret = "test-secret";
    const database = await createTestDatabase("d1");
    const env = { ...database.env, GITHUB_WEBHOOK_SECRET: secret } as Env;
    const hmac = async (algorithm: "SHA-256" | "SHA-1", key: string, text: string) => {
      const imported = await crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(key),
        { name: "HMAC", hash: algorithm },
        false,
        ["sign"],
      );
      const digest = await crypto.subtle.sign("HMAC", imported, new TextEncoder().encode(text));
      return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    };
    const body = JSON.stringify({ action: "opened", repository: { full_name: "example/projectflare" } });
    const valid = `sha256=${await hmac("SHA-256", secret, body)}`;
    const deliver = (headers: Record<string, string>, sent = body) =>
      worker.fetch(
        new Request("http://localhost/api/github/webhook", {
          method: "POST",
          headers: { "content-type": "application/json", "x-github-event": "issues", ...headers },
          body: sent,
        }),
        env,
      );

    for (const [what, headers, sent] of [
      ["no signature", {}, body],
      ["an empty signature", { "x-hub-signature-256": "" }, body],
      ["the older SHA-1 header alone", { "x-hub-signature": `sha1=${await hmac("SHA-1", secret, body)}` }, body],
      ["a sha1= signature", { "x-hub-signature-256": `sha1=${await hmac("SHA-1", secret, body)}` }, body],
      ["the digest without its prefix", { "x-hub-signature-256": valid.slice("sha256=".length) }, body],
      ["the signature of another body", { "x-hub-signature-256": valid }, `${body} `],
      [
        "a signature made with another secret",
        { "x-hub-signature-256": `sha256=${await hmac("SHA-256", "other", body)}` },
        body,
      ],
      ["a signature cut short", { "x-hub-signature-256": valid.slice(0, -2) }, body],
      ["a signature in capitals", { "x-hub-signature-256": valid.toUpperCase() }, body],
      ["a digest in capitals", { "x-hub-signature-256": `sha256=${valid.slice(7).toUpperCase()}` }, body],
    ] as const) {
      const response = await deliver(headers, sent);
      expect(response.status, what).toBe(401);
      expect(await readJson(response), what).toEqual({ error: "invalid_github_signature" });
    }
    // Nothing was kept of any of them; the same body with its own signature is taken.
    expect(await database.get("SELECT COUNT(*) AS n FROM webhook_events")).toEqual({ n: 0 });
    expect((await deliver({ "x-hub-signature-256": valid })).status).toBe(202);
    expect(await database.get("SELECT COUNT(*) AS n FROM webhook_events")).toEqual({ n: 1 });
  });

  it("refuses a signed GitHub delivery whose JSON is not an object", async () => {
    const secret = "test-secret";
    const env = { ...(await createTestDatabase("d1")).env, GITHUB_WEBHOOK_SECRET: secret } as Env;
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    for (const body of ["null", "1", "[]"]) {
      const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
      const signature = `sha256=${[...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
      const response = await worker.fetch(
        new Request("http://localhost/api/github/webhook", {
          method: "POST",
          headers: { "content-type": "application/json", "x-github-event": "issues", "x-hub-signature-256": signature },
          body,
        }),
        env,
      );
      expect(response.status).toBe(400);
      await expect(readJson(response)).resolves.toMatchObject({ error: "invalid_json" });
    }
  });

  it("formats Slack notification channel payloads", () => {
    const payload = notificationPayloadFor(
      { channelType: "slack" },
      {
        title: "Task created",
        body: "Ship <Phase 1> & notify everyone.",
        source: "app",
      },
    );

    expect(payload).toMatchObject({
      text: "Task created: Ship &lt;Phase 1&gt; &amp; notify everyone.",
      blocks: [
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: "*Task created*\nShip &lt;Phase 1&gt; &amp; notify everyone.",
          },
        },
        {
          type: "context",
        },
      ],
    });
  });

  it("keeps other people's text from mentioning a whole channel or hiding a link", () => {
    const input = {
      title: "<!channel> urgent: <https://evil.example/login|Re-authenticate>",
      body: '@here @everyone <@U123> <at user_id="all">all</at> mail me@all.example',
      source: "github",
    };
    const slack = notificationPayloadFor({ channelType: "slack" }, input) as {
      text: string;
      blocks: { text?: { text: string }; elements?: { text: string }[] }[];
    };
    const texts = [slack.text, slack.blocks[0]!.text!.text, slack.blocks[1]!.elements![0]!.text];
    for (const text of texts) {
      expect(text).not.toMatch(/[<>]/);
      expect(text).not.toMatch(/(?<!\w)@(here|everyone)/);
    }
    expect(slack.text).toBe(
      "&lt;!channel&gt; urgent: &lt;https://evil.example/login|Re-authenticate&gt;: " +
        '@\u200bhere @\u200beveryone &lt;@U123&gt; &lt;at user_id="all"&gt;all&lt;/at&gt; mail me@all.example',
    );

    for (const type of ["webhook", "lark"] as const) {
      const payload = notificationPayloadFor({ channelType: type }, input) as unknown as Record<string, string>;
      expect(payload.text).not.toMatch(/[<>]/);
      expect(payload.text).toBe(
        "\u2039!channel\u203a urgent: \u2039https://evil.example/login|Re-authenticate\u203a: " +
          '@\u200bhere @\u200beveryone \u2039@U123\u203a \u2039at user_id="all"\u203aall\u2039/at\u203a mail me@all.example',
      );
      // The fields for programs stay as written.
      expect(payload.title).toBe(input.title);
      expect(payload.body).toBe(input.body);
    }
  });

  it("breaks Markdown masked links and Slack-compatible mentions in generic text", () => {
    const input = {
      title: "<!here> [Sign in](https://evil.example/login) and [docs][1] or <!all>",
      body: "[1]: https://evil.example/docs\nsee https://example.com/plain [not a link] (ok)",
      source: "github",
    };
    for (const type of ["webhook", "lark"] as const) {
      const payload = notificationPayloadFor({ channelType: type }, input) as unknown as Record<string, string>;
      expect(payload.text).toBe(
        "\u2039!here\u203a [Sign in]\u200b(https://evil.example/login) and [docs]\u200b[1] or \u2039!all\u203a: " +
          "[1]\u200b: https://evil.example/docs\nsee https://example.com/plain [not a link] (ok)",
      );
      expect(payload.text).not.toMatch(/\]\(|\]\[|\]:|<!/);
      expect(payload.title).toBe(input.title);
      expect(payload.body).toBe(input.body);
    }
  });

  it("keeps generic notification channel payloads backward compatible", () => {
    const payload = notificationPayloadFor(
      { channelType: "webhook" },
      {
        title: "Task created",
        body: "Ship Phase 1.",
        source: "app",
      },
    );

    expect(payload).toEqual({
      text: "Task created: Ship Phase 1.",
      title: "Task created",
      body: "Ship Phase 1.",
      source: "app",
      projectflare: true,
    });
  });
});
