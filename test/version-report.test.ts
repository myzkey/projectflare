import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  firstVersionReportAt,
  isInstanceId,
  readReportFacts,
  readVersionReportDestination,
  versionReportBlock,
} from "../packages/core/src/domain/version-report";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createApi, signIn } from "./support/api";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { instancePingSchema, violations } from "./support/instance-ping-contract";

const build = "0123456789ab";
const destination = "https://reports.example/v1/instances/ping";
const hour = 60 * 60 * 1000;

describe("what the running Worker can report", () => {
  const running = { version: "v1.2.3", build, database: "d1", channel: "stable" };

  it("reports a release by its version and a build between releases by the version it was built from", () => {
    expect(readReportFacts(running)).toEqual({
      ok: true,
      facts: { version: "1.2.3", build, database: "d1", releaseChannel: "stable" },
    });
    expect(readReportFacts({ ...running, version: `1.2.3+${build}`, database: "postgresql", channel: "edge" })).toEqual(
      { ok: true, facts: { version: "1.2.3", build, database: "postgresql", releaseChannel: "edge" } },
    );
  });

  it("names the field the contract would refuse instead of guessing or cutting it to fit", () => {
    for (const version of ["dev", null, "1.2", "v1.2.3-beta.1", "1.2.3 ", "1.2.123456", "1.2.3+a b"]) {
      expect(readReportFacts({ ...running, version })).toEqual({ ok: false, field: "version" });
    }
    for (const value of [null, "", "0123456789AB", "0123456789abc", "0123456789a", "https://a.io"]) {
      expect(readReportFacts({ ...running, build: value })).toEqual({ ok: false, field: "build" });
    }
    for (const database of [null, "postgres", "mysql"]) {
      expect(readReportFacts({ ...running, database })).toEqual({ ok: false, field: "database" });
    }
    for (const channel of [null, "", "beta", "Stable"]) {
      expect(readReportFacts({ ...running, channel })).toEqual({ ok: false, field: "channel" });
    }
  });

  it("takes only a plain https address as the destination, and has none of its own", () => {
    expect(readVersionReportDestination(undefined)).toEqual({ state: "unset" });
    expect(readVersionReportDestination("  ")).toEqual({ state: "unset" });
    expect(readVersionReportDestination(` ${destination} `)).toEqual({ state: "ok", url: destination });
    for (const value of [
      "http://reports.example/v1/instances/ping",
      "reports.example/v1/instances/ping",
      "https://user:secret@reports.example/ping",
      "https://reports.example/ping?key=1",
      "https://reports.example/ping?",
      "https://reports.example/ping#x",
      "https://reports.example/pi ng",
      "ftp://reports.example/ping",
      `https://reports.example/${"a".repeat(2000)}`,
    ]) {
      expect(readVersionReportDestination(value), value).toEqual({ state: "invalid" });
    }
  });

  it("says what stands in the way, the most decisive first", () => {
    const ok = { managed: false, forcedOff: false, destination: { state: "ok", url: destination } as const, running };
    expect(versionReportBlock(ok)).toBeNull();
    expect(versionReportBlock({ ...ok, running: { ...running, build: null } })).toBe("build");
    expect(versionReportBlock({ ...ok, destination: { state: "invalid" }, running: { ...running, build: null } })).toBe(
      "invalid_destination",
    );
    expect(versionReportBlock({ ...ok, destination: { state: "unset" } })).toBe("no_destination");
    expect(versionReportBlock({ ...ok, forcedOff: true, destination: { state: "unset" } })).toBe("forced_off");
    expect(versionReportBlock({ ...ok, forcedOff: true, managed: true })).toBe("managed");
  });

  it("accepts only a lower-case version 4 UUID as the id", () => {
    expect(isInstanceId(crypto.randomUUID())).toBe(true);
    expect(isInstanceId("3F2B8C1E-5D47-4A9B-8E6F-0C1D2A3B4C5D")).toBe(false);
    expect(isInstanceId("3f2b8c1e-5d47-1a9b-8e6f-0c1d2a3b4c5d")).toBe(false);
    expect(isInstanceId(null)).toBe(false);
  });

  it("spreads the first report over the next 24 hours, and never brings one forward", () => {
    const now = new Date("2027-01-02T10:00:00.000Z");
    expect(firstVersionReportAt(now, 0, null)).toBe("2027-01-02T10:00:00.000Z");
    expect(firstVersionReportAt(now, 0.5, null)).toBe("2027-01-02T22:00:00.000Z");
    expect(Date.parse(firstVersionReportAt(now, 1, null))).toBeLessThan(now.getTime() + 24 * hour);
    expect(firstVersionReportAt(now, Number.NaN, null)).toBe("2027-01-02T10:00:00.000Z");
    // Switched off and on again an hour after a report: the next one waits its 21 hours first.
    expect(firstVersionReportAt(now, 0, "2027-01-02T09:00:00.000Z")).toBe("2027-01-03T06:00:00.000Z");
    expect(firstVersionReportAt(now, 0.5, "2027-01-02T09:00:00.000Z")).toBe("2027-01-03T18:00:00.000Z");
    expect(firstVersionReportAt(now, 0, "2026-12-01T00:00:00.000Z")).toBe("2027-01-02T10:00:00.000Z");
  });
});

describe.each(testDialects)("the version report's choice and id on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;
  let requests: string[];
  const api = createApi(() => env);
  const path = "/api/system/version-report";
  const row = () => db.get<Record<string, any>>("SELECT * FROM instance_version_report");
  const audited = () => db.all("SELECT action, metadata_json FROM audit_logs WHERE target_type = 'version_report'");

  beforeEach(async () => {
    requests = [];
    vi.stubGlobal("fetch", async (input: string | URL | Request) => {
      requests.push(String(input instanceof Request ? input.url : input));
      throw new Error("no request may leave");
    });
    db = await createTestDatabase(dialect);
    env = {
      ...db.env,
      APP_VERSION: "v1.2.3",
      BUILD_ID: build,
      UPDATE_CHANNEL: "stable",
      VERSION_REPORT_URL: destination,
    } as Env;
    for (const email of ["owner@example.com", "member@example.com"]) await signIn(env, email);
    await db.exec(
      "INSERT INTO workspace_members (workspace_id, user_id, role) SELECT 'ws_demo', id, 'member' FROM users WHERE email = 'member@example.com'",
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    // Nothing in this file may reach the network: there is no sender yet, and a choice alone sends nothing.
    if (requests.length > 0) throw new Error(`requests left: ${requests.join(", ")}`);
  });

  it("is off until an admin chooses: no record, no id, and the body shown has none", async () => {
    expect(await row()).toBeUndefined();
    const { status, body } = await api("GET", path);
    expect(status).toBe(200);
    expect(body).toEqual({
      choice: null,
      decidedAt: null,
      blockedBy: null,
      sending: false,
      destination,
      instanceId: null,
      payload: {
        schemaVersion: 1,
        instanceId: null,
        version: "1.2.3",
        build,
        database: dialect === "postgres" ? "postgresql" : "d1",
        releaseChannel: "stable",
      },
      nextSendAt: null,
      lastAttemptAt: null,
      lastResult: null,
      lastSentAt: null,
    });
    // Reading makes nothing.
    expect(await row()).toBeUndefined();
  });

  it("is for the installation's admins only", async () => {
    for (const [method, route, body] of [
      ["GET", path, undefined],
      ["PUT", path, { enabled: true }],
      ["POST", `${path}/instance-id`, {}],
    ] as const) {
      expect((await api(method, route, body, "member@example.com")).status).toBe(403);
      expect((await api(method, route, body, null)).status).toBe(401);
    }
    expect(await row()).toBeUndefined();
    expect(await audited()).toEqual([]);
  });

  it("makes the id on the first yes, and shows a body that is exactly the contract's", async () => {
    const before = Date.now();
    const { status, body } = await api("PUT", path, { enabled: true });
    expect(status).toBe(200);
    expect(body).toMatchObject({ choice: "on", blockedBy: null, sending: true, destination });
    expect(isInstanceId(body.instanceId)).toBe(true);
    expect(body.payload.instanceId).toBe(body.instanceId);
    expect(violations(instancePingSchema, body.payload)).toEqual([]);
    expect(Object.keys(body.payload)).toEqual([
      "schemaVersion",
      "instanceId",
      "version",
      "build",
      "database",
      "releaseChannel",
    ]);
    // The first report is due at some moment of the next 24 hours.
    const due = Date.parse(body.nextSendAt);
    expect(due).toBeGreaterThanOrEqual(before);
    expect(due).toBeLessThan(Date.now() + 24 * hour);
    expect(await row()).toMatchObject({ id: "default", choice: "on", instance_id: body.instanceId, failures: 0 });
    // Audited, without the id.
    const entries = await audited();
    expect(entries.map((entry) => entry.action)).toEqual(["system.version_report.enable"]);
    expect(JSON.stringify(entries)).not.toContain(body.instanceId);

    // Saying yes again changes nothing: the same id, the same time, no second entry.
    const again = await api("PUT", path, { enabled: true });
    expect(again.body).toEqual(body);
    expect(await audited()).toHaveLength(1);
    expect((await api("GET", path)).body).toEqual(body);
  });

  it("derives the id from nothing of the installation", async () => {
    const ids = new Set<string>();
    for (let round = 0; round < 3; round += 1) {
      const { body } = await api("PUT", path, { enabled: true });
      ids.add(body.instanceId);
      await db.exec("DELETE FROM instance_version_report");
    }
    // The same owner, organization, host and database each time, and a different id each time.
    expect(ids.size).toBe(3);
  });

  it("keeps the id when the report is switched off and on again, and sends nothing while off", async () => {
    const on = (await api("PUT", path, { enabled: true })).body;
    const off = (await api("PUT", path, { enabled: false })).body;
    expect(off).toMatchObject({ choice: "off", sending: false, instanceId: on.instanceId, nextSendAt: null });
    expect(await row()).toMatchObject({ choice: "off", instance_id: on.instanceId, next_send_at: null });
    expect((await api("PUT", path, { enabled: false })).body).toEqual(off);
    const back = (await api("PUT", path, { enabled: true })).body;
    expect(back).toMatchObject({ choice: "on", sending: true, instanceId: on.instanceId });
    expect(back.nextSendAt).not.toBeNull();
    expect((await audited()).map((entry) => entry.action)).toEqual([
      "system.version_report.enable",
      "system.version_report.disable",
      "system.version_report.enable",
    ]);
  });

  it("records a no from someone who never said yes, without making an id", async () => {
    const { body } = await api("PUT", path, { enabled: false });
    expect(body).toMatchObject({ choice: "off", sending: false, instanceId: null, nextSendAt: null });
    expect(body.payload.instanceId).toBeNull();
    expect(await row()).toMatchObject({ choice: "off", instance_id: null, instance_id_created_at: null });
  });

  it("ends with one id when two admins say yes at the same moment", async () => {
    const answers = await Promise.all([
      api("PUT", path, { enabled: true }),
      api("PUT", path, { enabled: true }),
      api("PUT", path, { enabled: true }),
    ]);
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200]);
    const stored = (await row())?.instance_id;
    expect(isInstanceId(stored)).toBe(true);
    expect((await api("GET", path)).body.instanceId).toBe(stored);
    expect(await db.all("SELECT id FROM instance_version_report")).toHaveLength(1);
  });

  it("makes a new id on request, only where one exists", async () => {
    expect((await api("POST", `${path}/instance-id`, {})).body).toMatchObject({
      error: "version_report_never_enabled",
    });
    expect(await row()).toBeUndefined();
    const on = (await api("PUT", path, { enabled: true })).body;
    const renewed = await api("POST", `${path}/instance-id`, {});
    expect(renewed.status).toBe(200);
    expect(isInstanceId(renewed.body.instanceId)).toBe(true);
    expect(renewed.body.instanceId).not.toBe(on.instanceId);
    // The choice and the time of the next report stay.
    expect(renewed.body).toMatchObject({ choice: "on", nextSendAt: on.nextSendAt });
    expect((await audited()).map((entry) => entry.action)).toEqual([
      "system.version_report.enable",
      "system.version_report.renew_id",
    ]);
    // Also while off: the next yes then starts with the new id.
    await api("PUT", path, { enabled: false });
    const whileOff = (await api("POST", `${path}/instance-id`, {})).body;
    expect(whileOff.instanceId).not.toBe(renewed.body.instanceId);
    expect((await api("PUT", path, { enabled: true })).body.instanceId).toBe(whileOff.instanceId);
  });

  it("takes true or false and nothing else", async () => {
    for (const enabled of ["true", 1, null, undefined, "on"]) {
      const { status, body } = await api("PUT", path, { enabled });
      expect(status).toBe(400);
      expect(body).toMatchObject({ error: "invalid_field", field: "enabled" });
    }
    expect(await row()).toBeUndefined();
  });

  it("says why nothing can be sent, also after a yes", async () => {
    const as = async (change: Partial<Env>) => {
      const previous = env;
      env = { ...env, ...change } as Env;
      const { body } = await api("GET", path);
      env = previous;
      return body;
    };
    await api("PUT", path, { enabled: true });
    expect(await as({})).toMatchObject({ choice: "on", sending: true, blockedBy: null });
    expect(await as({ VERSION_REPORT_URL: undefined })).toMatchObject({
      choice: "on",
      sending: false,
      blockedBy: "no_destination",
      destination: null,
    });
    expect(await as({ VERSION_REPORT_URL: "http://reports.example/ping" })).toMatchObject({
      sending: false,
      blockedBy: "invalid_destination",
      destination: null,
    });
    for (const value of ["off", "OFF", " false ", "0"]) {
      expect(await as({ VERSION_REPORT: value })).toMatchObject({
        choice: "on",
        sending: false,
        blockedBy: "forced_off",
      });
    }
    // Only "off" forces it off, and the update check's switch is another one.
    expect(await as({ VERSION_REPORT: "on" })).toMatchObject({ sending: true });
    expect(await as({ UPDATE_CHECK: "off" })).toMatchObject({ sending: true, blockedBy: null });
    // A Worker without an official build id does not report, and the body is not shown as if it would.
    expect(await as({ BUILD_ID: undefined })).toMatchObject({ sending: false, blockedBy: "build", payload: null });
    expect(await as({ APP_VERSION: undefined })).toMatchObject({ sending: false, blockedBy: "version" });
    expect(await as({ UPDATE_CHANNEL: "beta" })).toMatchObject({ sending: false, blockedBy: "channel" });
  });

  it("takes a yes only while a report can be sent, and a no always", async () => {
    const put = async (change: Partial<Env>, enabled: boolean) => {
      const previous = env;
      env = { ...env, ...change } as Env;
      const answer = await api("PUT", path, { enabled });
      env = previous;
      return answer;
    };
    // Nothing to agree to: no destination to show, a report forced off, or no body to show.
    for (const [change, blockedBy] of [
      [{ VERSION_REPORT_URL: undefined }, "no_destination"],
      [{ VERSION_REPORT_URL: "http://reports.example/ping" }, "invalid_destination"],
      [{ VERSION_REPORT: "off" }, "forced_off"],
      [{ BUILD_ID: undefined }, "build"],
      [{ APP_VERSION: "dev" }, "version"],
    ] as const) {
      const { status, body } = await put(change, true);
      expect(status).toBe(409);
      expect(body).toMatchObject({ error: "version_report_unavailable", blockedBy });
    }
    expect(await row()).toBeUndefined();
    expect(await audited()).toEqual([]);
    // A no is recorded whatever the setup, and a yes that stands can always be taken back.
    expect((await put({ VERSION_REPORT_URL: undefined }, false)).body).toMatchObject({ choice: "off" });
    await api("PUT", path, { enabled: true });
    const off = await put({ VERSION_REPORT: "off" }, false);
    expect(off.status).toBe(200);
    expect(off.body).toMatchObject({ choice: "off", sending: false });
  });

  it("leaves a managed instance out: it is known to its control plane", async () => {
    const { systemUpdateRoutes } = await import("../packages/cloudflare/src/presentation/http/system-update-routes");
    const managed = { ...env, AUTH_MODE: "managed", MANAGED_INSTANCE_ID: "inst_a" } as Env;
    const context = (method: string, body?: unknown) =>
      ({
        env: managed,
        request: new Request(`http://pf.test${path}`, { method, body: body ? JSON.stringify(body) : undefined }),
        access: { user: { id: "usr_owner" } },
      }) as never;
    const overview = await systemUpdateRoutes["GET /api/system/version-report"](context("GET"));
    await expect(overview.json()).resolves.toMatchObject({ choice: null, sending: false, blockedBy: "managed" });
    await expect(
      systemUpdateRoutes["PUT /api/system/version-report"](context("PUT", { enabled: true })),
    ).rejects.toMatchObject({ code: "managed_by_control_plane", status: 403 });
    await expect(
      systemUpdateRoutes["POST /api/system/version-report/instance-id"](context("POST")),
    ).rejects.toMatchObject({ code: "managed_by_control_plane", status: 403 });
    expect(await row()).toBeUndefined();
  });
});
