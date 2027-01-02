import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isNewerRelease, isReleaseCheckDue, staleUpdateError } from "../packages/core/src/domain/system-update";
import worker from "../packages/cloudflare/src";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { runScheduledWork } from "../packages/cloudflare/src/presentation/http/scheduled-work";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { signIn } from "./support/api";

const hook = "https://api.cloudflare.com/client/v4/workers/builds/deploy_hooks/hook_123";
const shaOld = "1111111111111111111111111111111111111111";
const shaNew = "2222222222222222222222222222222222222222";

describe("isNewerRelease", () => {
  const release = { tag: "v1.2.0", commitSha: shaNew, name: null, notes: null, url: null, publishedAt: null };
  const running = (tag: string | null, commitSha: string | null = shaOld) => ({
    version: "x",
    build: commitSha?.slice(0, 12) ?? null,
    tag,
    commitSha,
  });

  it("compares release versions, never offering an older one", () => {
    expect(isNewerRelease(release, running("v1.1.9"))).toBe(true);
    expect(isNewerRelease(release, running("v1.2.0-beta.1"))).toBe(true);
    expect(isNewerRelease(release, running("v1.10.0"))).toBe(false);
    expect(isNewerRelease(release, running("v1.2.0", shaNew))).toBe(false);
  });

  it("offers any release to a build of the repository's own files", () => {
    expect(isNewerRelease(release, running(null))).toBe(true);
    expect(isNewerRelease(release, { version: "x", build: shaNew.slice(0, 12), tag: null, commitSha: null })).toBe(
      false,
    );
  });
});

describe("staleUpdateError", () => {
  const base = {
    id: "upd_1",
    tag: "v1.0.0",
    commit_sha: shaNew,
    from_build: null,
    requested_by_user_id: null,
    hook_build_uuid: null,
    build_uuid: null,
    error: null,
    requested_at: "2026-12-01T00:00:00.000Z",
    started_at: null,
    finished_at: null,
  };
  const at = (minutes: number) => new Date(Date.parse(base.requested_at) + minutes * 60_000);

  it("gives up an update no build picked up, or a build that never reported back", () => {
    expect(staleUpdateError({ ...base, status: "requested" }, at(10))).toBeNull();
    expect(staleUpdateError({ ...base, status: "requested" }, at(21))).toBe("build_not_started");
    const building = { ...base, status: "building" as const, started_at: at(5).toISOString() };
    expect(staleUpdateError(building, at(60))).toBeNull();
    expect(staleUpdateError(building, at(66))).toBe("build_timed_out");
  });
});

describe("isReleaseCheckDue", () => {
  it("is true when GitHub was never asked, and a day after it was last asked", () => {
    const now = new Date("2027-01-02T10:00:00.000Z");
    expect(isReleaseCheckDue(null, now)).toBe(true);
    expect(isReleaseCheckDue({ checkedAt: "2027-01-02T09:00:00.000Z" }, now)).toBe(false);
    expect(isReleaseCheckDue({ checkedAt: "2027-01-01T10:00:00.001Z" }, now)).toBe(false);
    expect(isReleaseCheckDue({ checkedAt: "2027-01-01T10:00:00.000Z" }, now)).toBe(true);
    expect(isReleaseCheckDue({ checkedAt: "not a time" }, now)).toBe(true);
  });
});

describe.each(testDialects)("system update API on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;
  let release: { tag_name: string; sha: string } | null;
  let hookCalls: number;
  let hookStatus: number;
  /** The release's metadata asset: undefined for none, null for one that cannot be downloaded, a string as it is. */
  let metadata: unknown;
  /** What GitHub's API answers with: 200, another status, or 0 for no answer at all. */
  let github: number;
  let requests: Array<{ url: string; headers: Headers; body: unknown }>;
  const official = (change: Record<string, unknown> = {}) => ({
    schemaVersion: 1,
    repository: "myzkey/projectflare",
    tag: "v1.2.0",
    version: "1.2.0",
    commit: shaNew,
    build: shaNew.slice(0, 12),
    channel: "stable",
    publishedAt: "2027-01-01T00:00:00Z",
    releaseNotesUrl: "https://github.com/myzkey/projectflare/releases/tag/v1.2.0",
    support: { minimumVersion: "1.1.0" },
    directUpgrade: { status: "verified", verifiedFrom: ["1.1.0"], minimumVersion: "1.1.0" },
    securityFixes: [],
    ...change,
  });

  const call = (email: string, method: string, path: string, body?: unknown) =>
    worker.fetch(
      new Request(`http://pf.test${path}`, {
        method,
        headers: { "CF-Access-Authenticated-User-Email": email, "content-type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      env,
    );
  const owner = (method: string, path: string, body?: unknown) => call("owner@example.com", method, path, body);
  const json = async (response: Response) => (await response.json()) as Record<string, any>;

  beforeEach(async () => {
    release = { tag_name: "v1.2.0", sha: shaNew };
    hookCalls = 0;
    hookStatus = 200;
    metadata = undefined;
    github = 200;
    requests = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input);
      requests.push({ url, headers: new Headers(init?.headers), body: init?.body ?? null });
      if (url === "https://api.github.com/repos/myzkey/projectflare/releases/latest") {
        if (github === 0) throw new TypeError("network down");
        if (github !== 200) {
          return new Response("{}", {
            status: github,
            headers: { "x-ratelimit-remaining": github === 403 ? "0" : "9" },
          });
        }
        return release
          ? Response.json({
              tag_name: release.tag_name,
              name: "Release",
              body: "Notes",
              html_url: "https://gh/r",
              // The address GitHub names is not the one that is read.
              assets:
                metadata === undefined
                  ? []
                  : [{ name: "release-metadata.json", size: 10, browser_download_url: "https://evil.example/m.json" }],
            })
          : new Response("{}", { status: 404 });
      }
      if (url.startsWith("https://api.github.com/repos/myzkey/projectflare/commits/")) {
        return new Response(release?.sha ?? "", { status: release ? 200 : 404 });
      }
      if (
        url === `https://github.com/myzkey/projectflare/releases/download/${release?.tag_name}/release-metadata.json`
      ) {
        if (metadata === null) return new Response("gone", { status: 500 });
        return new Response(typeof metadata === "string" ? metadata : JSON.stringify(metadata));
      }
      if (url === hook && init?.method === "POST") {
        hookCalls += 1;
        return Response.json({ result: { build_uuid: `build_${hookCalls}` } }, { status: hookStatus });
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    db = await createTestDatabase(dialect);
    env = {
      ...db.env,
      DEPLOY_HOOK_URL: hook,
      APP_VERSION: "v1.1.0",
      BUILD_ID: shaOld.slice(0, 12),
      RELEASE_TAG: "v1.1.0",
      SOURCE_COMMIT: shaOld,
    } as Env;
    // The first sign-in owns the installation; the second is a plain member.
    for (const email of ["owner@example.com", "member@example.com"]) {
      await signIn(env, email);
    }
    await db.exec(
      "INSERT INTO workspace_members (workspace_id, user_id, role) SELECT 'ws_demo', id, 'member' FROM users WHERE email = 'member@example.com'",
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("leaves a managed instance's updates to its control plane", async () => {
    const { systemUpdateRoutes } = await import("../packages/cloudflare/src/presentation/http/system-update-routes");
    const managed = { ...env, AUTH_MODE: "managed", MANAGED_INSTANCE_ID: "inst_a" } as Env;
    const context = (method: string) =>
      ({
        env: managed,
        request: new Request("http://pf.test/api/system/update", {
          method,
          body: method === "POST" ? "{}" : undefined,
        }),
        access: { user: { id: "usr_owner" } },
      }) as never;
    await expect(systemUpdateRoutes["POST /api/system/update"](context("POST"))).rejects.toMatchObject({
      code: "managed_by_control_plane",
      status: 403,
    });
    await expect(systemUpdateRoutes["POST /api/system/update/check"](context("POST"))).rejects.toMatchObject({
      code: "managed_by_control_plane",
    });
    const overview = await systemUpdateRoutes["GET /api/system/update"](context("GET"));
    await expect(overview.json()).resolves.toMatchObject({ managedBy: "control_plane" });
    expect(hookCalls).toBe(0);
    await expect(json(await owner("GET", "/api/system/update"))).resolves.toMatchObject({ managedBy: null });
  });

  it("checks for a release and updates to it once, recording who asked", async () => {
    const checked = await json(await owner("POST", "/api/system/update/check"));
    expect(checked).toMatchObject({
      latest: { tag: "v1.2.0", commitSha: shaNew },
      updateAvailable: true,
      hookConfigured: true,
    });
    expect(JSON.stringify(checked)).not.toContain("deploy_hooks");

    const requested = await owner("POST", "/api/system/update", { tag: "v1.2.0" });
    expect(requested.status).toBe(200);
    expect((await json(requested)).active).toMatchObject({
      tag: "v1.2.0",
      commitSha: shaNew,
      status: "requested",
      hookBuildUuid: "build_1",
    });
    expect(hookCalls).toBe(1);

    const again = await owner("POST", "/api/system/update", { tag: "v1.2.0" });
    expect(again.status).toBe(409);
    await expect(json(again)).resolves.toMatchObject({ error: "update_in_progress" });
    expect(hookCalls).toBe(1);

    const audit = await db.all<{ action: string; outcome: string }>(
      "SELECT action, outcome FROM audit_logs WHERE target_type = 'system_update' ORDER BY created_at",
    );
    expect(audit.map((row) => `${row.action}:${row.outcome}`)).toEqual(
      expect.arrayContaining(["system.update.check:success", "system.update.request:success"]),
    );
  });

  it("counts the update as done once the Worker runs its commit", async () => {
    await owner("POST", "/api/system/update", { tag: "v1.2.0" });
    env = { ...env, RELEASE_TAG: "v1.2.0", SOURCE_COMMIT: shaNew, BUILD_ID: shaNew.slice(0, 12) } as Env;
    const overview = await json(await owner("GET", "/api/system/update"));
    expect(overview.active).toBeNull();
    expect(overview.updates[0]).toMatchObject({ status: "deployed" });
    expect(overview.updateAvailable).toBe(false);
  });

  it("gives up an update no build picked up, so the next one can start", async () => {
    await owner("POST", "/api/system/update", { tag: "v1.2.0" });
    await db.exec("UPDATE system_updates SET requested_at = '2000-01-01T00:00:00.000Z'");
    const overview = await json(await owner("GET", "/api/system/update"));
    expect(overview.active).toBeNull();
    expect(overview.updates[0]).toMatchObject({ status: "failed", error: "build_not_started" });
    expect((await owner("POST", "/api/system/update", { tag: "v1.2.0" })).status).toBe(200);
  });

  it("frees the lock when the deploy hook fails", async () => {
    hookStatus = 500;
    const failed = await owner("POST", "/api/system/update", { tag: "v1.2.0" });
    expect(failed.status).toBe(502);
    const overview = await json(await owner("GET", "/api/system/update"));
    expect(overview.active).toBeNull();
    expect(overview.updates[0]).toMatchObject({ status: "failed" });
  });

  it("refuses anything but the latest release, and says when there is none", async () => {
    expect((await owner("POST", "/api/system/update", { tag: "main" })).status).toBe(400);
    await expect(json(await owner("POST", "/api/system/update", { tag: "v1.1.5" }))).resolves.toMatchObject({
      error: "release_not_latest",
    });
    release = null;
    const none = await json(await owner("POST", "/api/system/update/check"));
    expect(none).toMatchObject({ latest: null, updateAvailable: false, checkError: null });
    await expect(json(await owner("POST", "/api/system/update", { tag: "v1.2.0" }))).resolves.toMatchObject({
      error: "no_release",
    });
    expect(hookCalls).toBe(0);
  });

  it("needs the deploy hook secret", async () => {
    env = { ...env, DEPLOY_HOOK_URL: "https://evil.example/hook" } as Env;
    expect((await json(await owner("GET", "/api/system/update"))).hookConfigured).toBe(false);
    await expect(json(await owner("POST", "/api/system/update", { tag: "v1.2.0" }))).resolves.toMatchObject({
      error: "deploy_hook_not_configured",
    });
  });

  it("reads the official metadata of the latest release and keeps it with the check", async () => {
    metadata = official();
    const checked = await json(await owner("POST", "/api/system/update/check"));
    expect(checked).toMatchObject({
      latest: { tag: "v1.2.0" },
      metadataStatus: "ok",
      metadata: { version: "1.2.0", support: { minimumVersion: "1.1.0" }, directUpgrade: { status: "verified" } },
      checkEnabled: true,
      checkStale: false,
    });
    expect(checked.releaseCheckedAt).toBe(checked.checkedAt);
    // Stored: the next look needs no request.
    requests = [];
    await expect(json(await owner("GET", "/api/system/update"))).resolves.toMatchObject({
      metadataStatus: "ok",
      metadata: { commit: shaNew },
    });
    expect(requests).toEqual([]);
  });

  it("says what the metadata means for the running version, and nothing without it", async () => {
    const advisory = (id: string, severity: string, fixedIn: string, introducedIn: string | null = null) => ({
      id,
      severity,
      fixedIn,
      introducedIn,
      url: `https://github.com/myzkey/projectflare/security/advisories/${id}`,
    });
    metadata = official({
      securityFixes: [
        advisory("GHSA-old", "high", "1.1.0"),
        advisory("GHSA-new", "critical", "1.2.0", "1.1.0"),
        advisory("GHSA-later", "low", "1.2.0", "1.1.5"),
      ],
    });
    const assessmentOf = async (tag: string | null) => {
      env = { ...env, RELEASE_TAG: tag ?? "", APP_VERSION: tag ?? "1.1.0+abc" } as Env;
      return (await json(await owner("GET", "/api/system/update"))).assessment;
    };
    await owner("POST", "/api/system/update/check");

    // Supported, tested, and concerned by the one fix its version lacks.
    const current = await assessmentOf("v1.1.0");
    expect(current).toMatchObject({ version: "1.1.0", support: "supported", directUpgrade: "verified" });
    expect(current.securityFixes.map((fix: { id: string }) => fix.id)).toEqual(["GHSA-new"]);
    // Older than the floor: out of support, and its direct update was not tested.
    const old = await assessmentOf("v1.0.9");
    expect(old).toMatchObject({ support: "unsupported", directUpgrade: "unverified" });
    expect(old.securityFixes.map((fix: { id: string }) => fix.id)).toEqual(["GHSA-old"]);
    // Inside the supported range, but not a version the upgrade CI started from.
    expect(await assessmentOf("v1.1.7")).toMatchObject({ support: "supported", directUpgrade: "unverified" });
    // The latest itself lacks nothing.
    expect(await assessmentOf("v1.2.0")).toMatchObject({ support: "supported", securityFixes: [] });
    // A build of the repository's own files, or a pre-release: nothing can be said.
    const unknown = { support: "unknown", securityFixes: null, directUpgrade: "unknown" };
    expect(await assessmentOf(null)).toEqual({ version: null, ...unknown });
    expect(await assessmentOf("v1.2.0-beta.1")).toEqual({ version: null, ...unknown });

    // No floor stated: support is unknown, the rest is still known.
    metadata = official({ support: { minimumVersion: null } });
    await owner("POST", "/api/system/update/check");
    expect(await assessmentOf("v1.1.0")).toMatchObject({
      support: "unknown",
      securityFixes: [],
      directUpgrade: "verified",
    });

    // Without valid metadata nothing is derived, whatever the version.
    for (const value of [undefined, null, "{ not json", official({ schemaVersion: 2 })]) {
      metadata = value;
      await owner("POST", "/api/system/update/check");
      expect(await assessmentOf("v1.1.0")).toEqual({ version: "1.1.0", ...unknown });
    }
  });

  it("asks only the official repository, and sends nothing about the installation", async () => {
    metadata = official();
    await owner("POST", "/api/system/update/check");
    expect(requests.map((request) => request.url)).toEqual([
      "https://api.github.com/repos/myzkey/projectflare/releases/latest",
      "https://api.github.com/repos/myzkey/projectflare/commits/v1.2.0",
      "https://github.com/myzkey/projectflare/releases/download/v1.2.0/release-metadata.json",
    ]);
    for (const request of requests) {
      expect(request.body).toBeNull();
      expect([...request.headers.keys()].sort().join()).toMatch(/^(accept,)?user-agent$/);
      const sent = `${request.url} ${[...request.headers.values()].join(" ")}`;
      for (const secret of ["v1.1.0", shaOld, shaOld.slice(0, 12), "pf.test", "owner@example.com"]) {
        expect(sent).not.toContain(secret);
      }
    }
  });

  it("treats a release without usable metadata as unknown, and still updates to it", async () => {
    const statusFor = async (value: unknown) => {
      metadata = value;
      const checked = await json(await owner("POST", "/api/system/update/check"));
      expect(checked).toMatchObject({
        latest: { tag: "v1.2.0" },
        updateAvailable: true,
        metadata: null,
        checkError: null,
      });
      return checked.metadataStatus;
    };
    // v0.0.1 to v0.0.5 have no metadata asset.
    expect(await statusFor(undefined)).toBe("missing");
    expect(await statusFor(null)).toBe("unavailable");
    expect(await statusFor("{ not json")).toBe("invalid");
    expect(await statusFor("x".repeat(70_000))).toBe("invalid");
    expect(await statusFor(official({ support: "yes" }))).toBe("invalid");
    expect(await statusFor(official({ schemaVersion: 2 }))).toBe("unsupported_schema");
    expect(await statusFor(official({ commit: shaOld, build: shaOld.slice(0, 12) }))).toBe("mismatch");
    expect(await statusFor(official({ tag: "v1.1.0", version: "1.1.0" }))).toBe("mismatch");
    expect(await statusFor(official({ channel: "beta" }))).toBe("not_stable");
    expect((await owner("POST", "/api/system/update", { tag: "v1.2.0" })).status).toBe(200);
  });

  it("keeps what was verified when GitHub fails, with its age and why", async () => {
    metadata = official();
    const first = await json(await owner("POST", "/api/system/update/check"));
    for (const [status, code] of [
      [403, "github_rate_limited"],
      [429, "github_rate_limited"],
      [500, "github_unavailable"],
      [0, "github_unreachable"],
    ] as const) {
      github = status;
      const failed = await owner("POST", "/api/system/update/check");
      expect(failed.status).toBe(502);
      await expect(json(failed)).resolves.toMatchObject({ error: "release_check_failed" });
      const overview = await json(await owner("GET", "/api/system/update"));
      expect(overview).toMatchObject({
        checkError: code,
        latest: { tag: "v1.2.0" },
        metadataStatus: "ok",
        metadata: { version: "1.2.0" },
        releaseCheckedAt: first.releaseCheckedAt,
      });
    }
    // An update is never started from the stored answer: GitHub is asked again.
    expect((await owner("POST", "/api/system/update", { tag: "v1.2.0" })).status).toBe(502);
    expect(hookCalls).toBe(0);

    await db.exec("UPDATE system_release_checks SET release_checked_at = '2000-01-01T00:00:00.000Z'");
    await expect(json(await owner("GET", "/api/system/update"))).resolves.toMatchObject({ checkStale: true });
    github = 200;
    await expect(json(await owner("POST", "/api/system/update/check"))).resolves.toMatchObject({
      checkStale: false,
      checkError: null,
    });
  });

  it("never trusts a stored row as it is", async () => {
    metadata = official();
    await owner("POST", "/api/system/update/check");
    await db.exec(`UPDATE system_release_checks SET commit_sha = '${shaOld}'`);
    await expect(json(await owner("GET", "/api/system/update"))).resolves.toMatchObject({
      metadataStatus: "invalid",
      metadata: null,
    });
    // A row from before the metadata columns: the release is known, its metadata was never looked at.
    await db.exec(
      "UPDATE system_release_checks SET metadata = NULL, metadata_status = NULL, release_checked_at = NULL",
    );
    const old = await json(await owner("GET", "/api/system/update"));
    expect(old).toMatchObject({ latest: { tag: "v1.2.0" }, metadataStatus: null, metadata: null });
    expect(old.releaseCheckedAt).toBe(old.checkedAt);
  });

  it("asks GitHub for nothing when the check is switched off", async () => {
    metadata = official();
    await owner("POST", "/api/system/update/check");
    requests = [];
    env = { ...env, UPDATE_CHECK: "off" } as Env;
    const check = await owner("POST", "/api/system/update/check");
    expect(check.status).toBe(409);
    await expect(json(check)).resolves.toMatchObject({ error: "update_check_disabled" });
    await expect(json(await owner("POST", "/api/system/update", { tag: "v1.2.0" }))).resolves.toMatchObject({
      error: "update_check_disabled",
    });
    // What was stored before stays readable.
    await expect(json(await owner("GET", "/api/system/update"))).resolves.toMatchObject({
      checkEnabled: false,
      latest: { tag: "v1.2.0" },
    });
    expect(requests).toEqual([]);
    expect(hookCalls).toBe(0);
  });

  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
  const checkedAt = (hours: number) => db.exec(`UPDATE system_release_checks SET checked_at = '${hoursAgo(hours)}'`);
  const githubUrls = [
    "https://api.github.com/repos/myzkey/projectflare/releases/latest",
    "https://api.github.com/repos/myzkey/projectflare/commits/v1.2.0",
    "https://github.com/myzkey/projectflare/releases/download/v1.2.0/release-metadata.json",
  ];

  it("checks on the cron without being asked, at most once a day, and stores what an admin's check stores", async () => {
    metadata = official({
      securityFixes: [
        {
          id: "GHSA-aaaa-bbbb-cccc",
          severity: "high",
          fixedIn: "1.2.0",
          url: "https://github.com/myzkey/projectflare/security/advisories/GHSA-aaaa-bbbb-cccc",
        },
      ],
    });
    await runScheduledWork(env);
    // The same three requests as the admin's check, with nothing about the installation.
    expect(requests.map((request) => request.url)).toEqual(githubUrls);
    for (const request of requests) {
      expect(request.body).toBeNull();
      expect([...request.headers.keys()].sort().join()).toMatch(/^(accept,)?user-agent$/);
      const sent = `${request.url} ${[...request.headers.values()].join(" ")}`;
      for (const secret of ["v1.1.0", shaOld, shaOld.slice(0, 12), "pf.test", "owner@example.com"]) {
        expect(sent).not.toContain(secret);
      }
    }
    // The warning is there before any admin pressed anything.
    const overview = await json(await owner("GET", "/api/system/update"));
    expect(overview).toMatchObject({
      latest: { tag: "v1.2.0", commitSha: shaNew },
      checkError: null,
      metadataStatus: "ok",
      updateAvailable: true,
      assessment: { securityFixes: [{ id: "GHSA-aaaa-bbbb-cccc" }] },
    });
    expect(overview.releaseCheckedAt).toBe(overview.checkedAt);

    // The hourly cron runs again: nothing is asked until a day has passed.
    requests = [];
    await runScheduledWork(env);
    await checkedAt(23);
    await runScheduledWork(env);
    expect(requests).toEqual([]);
    await checkedAt(25);
    await runScheduledWork(env);
    expect(requests.map((request) => request.url)).toEqual(githubUrls);
    await runScheduledWork(env);
    expect(requests).toHaveLength(3);

    // An admin's own check counts too: the cron does not ask again the same day.
    await checkedAt(25);
    await owner("POST", "/api/system/update/check");
    requests = [];
    await runScheduledWork(env);
    expect(requests).toEqual([]);
    // Only the admin's check is an audited action.
    expect(await db.all("SELECT action FROM audit_logs WHERE target_type = 'system_update'")).toEqual([
      { action: "system.update.check" },
    ]);
  });

  it("asks nothing on the cron when the check is switched off, or on a managed instance", async () => {
    await runScheduledWork({ ...env, UPDATE_CHECK: "off" } as Env);
    await runScheduledWork({ ...env, AUTH_MODE: "managed", MANAGED_INSTANCE_ID: "inst_a" } as Env);
    expect(requests).toEqual([]);
    expect(await db.all("SELECT id FROM system_release_checks")).toEqual([]);

    // Also when a day has passed since a check made before it was switched off; what was stored stays.
    await owner("POST", "/api/system/update/check");
    await checkedAt(48);
    requests = [];
    await runScheduledWork({ ...env, UPDATE_CHECK: "off" } as Env);
    await runScheduledWork({ ...env, AUTH_MODE: "managed", MANAGED_INSTANCE_ID: "inst_a" } as Env);
    expect(requests).toEqual([]);
    await expect(json(await owner("GET", "/api/system/update"))).resolves.toMatchObject({
      latest: { tag: "v1.2.0" },
      checkedAt: (await db.all<{ checked_at: string }>("SELECT checked_at FROM system_release_checks"))[0]?.checked_at,
    });
  });

  it("keeps the last good answer when the cron's check fails, and waits a day before asking again", async () => {
    metadata = official();
    await runScheduledWork(env);
    const first = await json(await owner("GET", "/api/system/update"));
    for (const [status, code] of [
      [403, "github_rate_limited"],
      [500, "github_unavailable"],
      [0, "github_unreachable"],
    ] as const) {
      github = status;
      await checkedAt(25);
      requests = [];
      // The failure is stored with the check; the cron itself does not fail.
      await expect(runScheduledWork(env)).resolves.toBeUndefined();
      expect(requests).toHaveLength(1);
      const overview = await json(await owner("GET", "/api/system/update"));
      expect(overview).toMatchObject({
        checkError: code,
        latest: { tag: "v1.2.0" },
        metadataStatus: "ok",
        metadata: { version: "1.2.0" },
        releaseCheckedAt: first.releaseCheckedAt,
      });
      // A failed check is not tried again every hour.
      await runScheduledWork(env);
      expect(requests).toHaveLength(1);
    }
    github = 200;
    await checkedAt(25);
    await runScheduledWork(env);
    await expect(json(await owner("GET", "/api/system/update"))).resolves.toMatchObject({ checkError: null });
  });

  it("stores the failure of a first check on the cron, with no release", async () => {
    github = 0;
    await runScheduledWork(env);
    await expect(json(await owner("GET", "/api/system/update"))).resolves.toMatchObject({
      checkError: "github_unreachable",
      latest: null,
      releaseCheckedAt: null,
    });
  });

  it("is for the installation's admins only", async () => {
    expect((await call("member@example.com", "GET", "/api/system/update")).status).toBe(403);
    expect((await call("member@example.com", "POST", "/api/system/update", { tag: "v1.2.0" })).status).toBe(403);
    expect(hookCalls).toBe(0);
  });
});
