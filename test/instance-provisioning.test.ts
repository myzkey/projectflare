import { describe, expect, it } from "vitest";
import {
  deployEnvironment,
  lastStatementRows,
  ManifestError,
  overallStatus,
  ownership,
  parseManifest,
  queueConsumers,
  queueOwnership,
  queueState,
  r2MarkerHolder,
  redact,
  secretValues,
  siteConfig,
  type Stage,
  workerExists,
  workerOwnership,
} from "../scripts/cloudflare/instance-lib";
import { mergeSiteConfig } from "../scripts/cloudflare/release";
import { readFileSync } from "node:fs";

const manifest = (override: Record<string, unknown> = {}) => ({
  version: 1,
  instanceId: "acme-prod",
  accountId: "0123456789abcdef0123456789abcdef",
  release: { tag: "v0.1.0", commit: "a".repeat(40) },
  database: "d1",
  resources: { worker: "pf-acme", d1: "pf-acme", r2: "pf-acme-files", queue: "pf-acme-events" },
  url: "https://pf-acme.example.workers.dev/",
  vars: { OIDC_ISSUER: "https://idp.example.com/" },
  secrets: ["PROVISIONING_SECRET"],
  ...override,
});

describe("the instance manifest", () => {
  it("is read with its defaults and a normalized URL", () => {
    expect(parseManifest(manifest())).toMatchObject({
      instanceId: "acme-prod",
      database: "d1",
      url: "https://pf-acme.example.workers.dev",
      secrets: ["PROVISIONING_SECRET"],
    });
  });

  it.each([
    ["an unknown version", { version: 2 }, "version"],
    ["a bad instance id", { instanceId: "Acme Prod" }, "instanceId"],
    ["a moving target", { release: { tag: "main", commit: "a".repeat(40) } }, "release.tag"],
    ["a short commit", { release: { tag: "v1.0.0", commit: "abc123" } }, "release.commit"],
    ["shared resource names", { resources: { worker: "w", d1: "same", r2: "same", queue: "q-events" } }, "resources"],
    ["a plain-http URL", { url: "http://example.com" }, "url"],
    ["a secret in vars", { vars: { PROVISIONING_SECRET: "x" } }, "vars.PROVISIONING_SECRET"],
    ["PostgreSQL without Hyperdrive", { database: "postgres" }, "resources.hyperdrive"],
    ["an owner without the secret", { secrets: [], owner: { issuer: "i", subject: "s", email: "e@x" } }, "owner"],
  ])("refuses %s", (_name, override, field) => {
    expect(() => parseManifest(manifest(override))).toThrow(new RegExp(`manifest ${field.replace(".", "\\.")}`));
  });

  it("takes secret values from the environment only, and names the missing ones", () => {
    const parsed = parseManifest(manifest({ secrets: ["PROVISIONING_SECRET", "GITHUB_WEBHOOK_SECRET"] }));
    expect(
      secretValues(parsed, {
        PROJECTFLARE_SECRET_PROVISIONING_SECRET: "s1",
        PROJECTFLARE_SECRET_GITHUB_WEBHOOK_SECRET: "s2",
      }),
    ).toEqual({
      PROVISIONING_SECRET: "s1",
      GITHUB_WEBHOOK_SECRET: "s2",
    });
    expect(() => secretValues(parsed, { PROJECTFLARE_SECRET_PROVISIONING_SECRET: "s1" })).toThrow(ManifestError);
    expect(() => secretValues(parsed, {})).toThrow("missing secret values: PROVISIONING_SECRET, GITHUB_WEBHOOK_SECRET");
  });
});

describe("who owns a resource", () => {
  it("reuses its own, creates missing ones, claims empty ones and never touches another instance's", () => {
    expect(ownership("acme", { kind: "claimed", instanceId: "acme" })).toEqual({ action: "reuse", ok: true });
    expect(ownership("acme", { kind: "absent" })).toEqual({ action: "create", ok: true });
    expect(ownership("acme", { kind: "empty" })).toEqual({ action: "claim", ok: true });
    expect(ownership("acme", { kind: "claimed", instanceId: "globex" })).toMatchObject({
      ok: false,
      reason: "belongs to instance globex",
    });
    // Even with --adopt: another instance's claim stands.
    expect(ownership("acme", { kind: "claimed", instanceId: "globex" }, true)).toMatchObject({ ok: false });
    expect(ownership("acme", { kind: "unclaimed" })).toMatchObject({ ok: false });
    expect(ownership("acme", { kind: "unclaimed" }, true)).toEqual({ action: "claim", ok: true });
    expect(ownership("acme", { kind: "unknown", reason: "cannot read" })).toMatchObject({
      ok: false,
      reason: "cannot read",
    });
  });

  it("replaces an existing Worker only when its database is this instance's", () => {
    expect(workerOwnership(false, { action: "create", ok: true })).toMatchObject({ action: "create", ok: true });
    expect(workerOwnership(true, { action: "reuse", ok: true })).toMatchObject({ action: "reuse", ok: true });
    expect(workerOwnership(true, { action: "create", ok: true })).toMatchObject({ ok: false });
    expect(workerOwnership(true, { action: "claim", ok: true })).toMatchObject({ ok: false });
  });

  it("never claims an existing R2 bucket it could not read the claim of, nor one without a claim", () => {
    expect(r2MarkerHolder(true, '{"instanceId":"acme-prod"}')).toEqual({ kind: "claimed", instanceId: "acme-prod" });
    expect(ownership("acme-prod", r2MarkerHolder(true, '{"instanceId":"acme-prod"}'))).toMatchObject({
      action: "reuse",
      ok: true,
    });
    expect(ownership("acme-prod", r2MarkerHolder(true, '{"instanceId":"globex"}'))).toMatchObject({ ok: false });
    expect(r2MarkerHolder(true, "not json")).toEqual({ kind: "unclaimed" });
    // No marker: Wrangler cannot list the bucket, so it may hold another's files. Only --adopt claims it.
    const noMarker = r2MarkerHolder(false, "✘ [ERROR] The specified key does not exist.");
    expect(noMarker).toMatchObject({ kind: "unclaimed" });
    expect(ownership("acme-prod", noMarker)).toMatchObject({
      ok: false,
      reason: "exists without an instance claim and may hold objects (pass --adopt if it is this one)",
    });
    expect(ownership("acme-prod", noMarker, true)).toEqual({ action: "claim", ok: true });
    // Any other failure is not known, and refused even with --adopt.
    for (const failure of ["Authentication error [code: 10000]", "fetch failed", ""]) {
      const holder = r2MarkerHolder(false, failure);
      expect(holder).toEqual({ kind: "unknown", reason: "cannot read the R2 bucket's claim" });
      expect(ownership("acme-prod", holder, true)).toMatchObject({ ok: false });
    }
  });

  it("takes a Worker for absent only when Cloudflare says so, never when the call fails", () => {
    expect(workerExists(true, "[]")).toBe(true);
    const notFound =
      "✘ [ERROR] A request to the Cloudflare API failed.\n  This Worker does not exist on your account. [code: 10007]";
    expect(workerExists(false, notFound)).toBe(false);
    for (const failure of ["Authentication error [code: 10000]", "fetch failed", ""]) {
      expect(workerExists(false, failure)).toBeNull();
    }
    expect(workerOwnership(null, { action: "reuse", ok: true })).toMatchObject({
      ok: false,
      reason: "cannot tell whether a Worker with this name exists",
    });
  });

  it("uses a queue nobody else consumes", () => {
    const info = (consumers: string[], count = consumers.length) =>
      [
        "Queue Name: pf-acme-events",
        "Queue ID: 0123",
        "Number of Producers: 1",
        "Producers: worker:pf-globex",
        `Number of Consumers: ${count}`,
        ...(count > 0 ? [`Consumers: ${consumers.join(",")}`] : []),
      ].join("\n");
    const owner = (ok: boolean, output: string) => queueOwnership("pf-acme", queueState(ok, output));
    expect(owner(false, '✘ [ERROR] Queue "pf-acme-events" does not exist. To create it, run: ...')).toMatchObject({
      action: "create",
      ok: true,
    });
    expect(owner(true, info([]))).toMatchObject({ action: "claim", ok: true });
    expect(owner(true, info(["worker:pf-acme"]))).toMatchObject({ action: "reuse", ok: true });
    expect(owner(true, info(["worker:pf-acme", "worker:pf-globex"]))).toMatchObject({
      ok: false,
      reason: "consumed by pf-globex",
    });
    // A producer is not a consumer; a consumer of another kind is never this instance's Worker.
    expect(queueConsumers(info(["worker:pf-acme"]))).toEqual(["pf-acme"]);
    expect(owner(true, `${info(["HTTP Pull Consumer."])}\nPull messages using:\ncurl ...`)).toMatchObject({
      ok: false,
    });
    // What cannot be read is refused, not taken for a queue without consumers.
    expect(owner(false, "Authentication error [code: 10000]")).toMatchObject({
      ok: false,
      reason: "cannot read the queue",
    });
    expect(owner(true, "something else")).toMatchObject({ ok: false });
    expect(owner(true, info([], 1))).toMatchObject({ ok: false });
  });
});

describe("what the script hands to the deploy script and returns", () => {
  it("writes a site config of the instance's names and vars, with managed mode for a provisioned instance", () => {
    const parsed = parseManifest(manifest());
    const site = siteConfig(parsed, "11111111-2222-3333-4444-555555555555");
    expect(site).toContain('name = "pf-acme"');
    expect(site).toContain('database_id = "11111111-2222-3333-4444-555555555555"');
    expect(site).toContain('AUTH_MODE = "managed"');
    expect(site).toContain('MANAGED_INSTANCE_ID = "acme-prod"');
    expect(site).not.toContain("SECRET");
    // The release's bindings stay; the instance's vars are added.
    const merged = mergeSiteConfig(readFileSync("wrangler.toml", "utf8"), site);
    expect(merged).toContain("[[queues.consumers]]");
    expect(merged).toContain('OIDC_ISSUER = "https://idp.example.com/"');
    expect(deployEnvironment(parsed)).toMatchObject({
      CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
      PROJECTFLARE_WORKER_NAME: "pf-acme",
      PROJECTFLARE_QUEUE_NAME: "pf-acme-events",
    });
  });

  it("reads the claim's own answer, keeps secrets out of errors and tells ready, pending and failed apart", () => {
    const output =
      'log line\n[{"results":[],"success":true},{"results":[],"success":true},{"results":[{"instance_id":"acme"}],"success":true}]';
    expect(lastStatementRows(output)).toEqual([{ instance_id: "acme" }]);
    expect(lastStatementRows("no json")).toBeNull();
    expect(redact("curl -H 'Authorization: Bearer abc.def' failed with s3cret-value", { A: "s3cret-value" })).toBe(
      "curl -H 'Authorization: Bearer [redacted]' failed with [redacted]",
    );
    const done: Stage[] = [{ name: "deploy", status: "done" }];
    const checks = { database: "ok", schema: "ok", bindings: "ok" };
    expect(overallStatus(done, { ready: true, checks: { ...checks, auth: "ok" } })).toBe("ready");
    expect(overallStatus(done, { ready: false, checks: { ...checks, auth: "not_provisioned" } })).toBe("pending");
    expect(
      overallStatus(done, { ready: false, checks: { ...checks, bindings: "missing", auth: "not_provisioned" } }),
    ).toBe("failed");
    expect(overallStatus([{ name: "deploy", status: "failed" }], { ready: true })).toBe("failed");
    expect(overallStatus(done, null)).toBe("failed");
  });
});
