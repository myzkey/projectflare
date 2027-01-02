import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendScheduledVersionReportUseCase } from "../packages/core/src/application/usecases/manage-version-report";
import { nextVersionReport, versionReportResult } from "../packages/core/src/domain/version-report";
import type { Env } from "../packages/cloudflare/src/infrastructure/cloudflare/env";
import { createVersionReportPorts } from "../packages/cloudflare/src/infrastructure/adapters";
import { runScheduledWork } from "../packages/cloudflare/src/presentation/http/scheduled-work";
import { createApi, signIn } from "./support/api";
import { createTestDatabase, type TestDatabase, testDialects } from "./support/databases";
import { instancePingSchema, violations } from "./support/instance-ping-contract";

const build = "0123456789ab";
const destination = "https://reports.example/v1/instances/ping";
const minute = 60 * 1000;
const hour = 60 * minute;

describe("what an answer means and when the next report is due", () => {
  const now = new Date("2027-01-02T10:05:00.000Z");
  const after = (result: Parameters<typeof nextVersionReport>[0], change: Record<string, unknown> = {}) => {
    const next = nextVersionReport(result, { now, random: 0.5, failures: 0, retryAfter: null, ...change });
    return { inMs: Date.parse(next.nextSendAt) - now.getTime(), failures: next.failures };
  };

  it("reads every status", () => {
    expect(versionReportResult({ status: 204, retryAfter: null })).toBe("sent");
    expect(versionReportResult({ status: 200, retryAfter: null })).toBe("sent");
    for (const status of [400, 401, 403, 404, 405, 413, 422]) {
      expect(versionReportResult({ status, retryAfter: null })).toBe("rejected");
    }
    for (const status of [301, 302, 303, 307, 308]) {
      expect(versionReportResult({ status, retryAfter: null })).toBe("redirected");
    }
    expect(versionReportResult({ status: 429, retryAfter: "60" })).toBe("rate_limited");
    for (const status of [500, 502, 503, 504]) {
      expect(versionReportResult({ status, retryAfter: null })).toBe("unavailable");
    }
    expect(versionReportResult(null)).toBe("unreachable");
  });

  it("reports again in 24 hours, give or take three, after a report that was received or refused", () => {
    for (const result of ["sent", "rejected", "redirected"] as const) {
      expect(after(result)).toEqual({ inMs: 24 * hour, failures: 0 });
      expect(after(result, { random: 0 })).toEqual({ inMs: 21 * hour, failures: 0 });
      expect(after(result, { random: 0.25, failures: 4 })).toEqual({ inMs: 22.5 * hour, failures: 0 });
      const latest = after(result, { random: 0.999_999_9 }).inMs;
      expect(latest).toBeGreaterThan(26.9 * hour);
      expect(latest).toBeLessThan(27 * hour);
    }
  });

  it("honours Retry-After from 60 seconds up, once; a second 429 waits like any failure", () => {
    expect(after("rate_limited", { retryAfter: "60" })).toEqual({ inMs: minute, failures: 1 });
    expect(after("rate_limited", { retryAfter: "5" })).toEqual({ inMs: minute, failures: 1 });
    expect(after("rate_limited", { retryAfter: null })).toEqual({ inMs: minute, failures: 1 });
    expect(after("rate_limited", { retryAfter: "soon" })).toEqual({ inMs: minute, failures: 1 });
    expect(after("rate_limited", { retryAfter: "-5" })).toEqual({ inMs: minute, failures: 1 });
    expect(after("rate_limited", { retryAfter: "7200" })).toEqual({ inMs: 2 * hour, failures: 1 });
    expect(after("rate_limited", { retryAfter: "Sat, 02 Jan 2027 10:35:00 GMT" })).toEqual({
      inMs: 30 * minute,
      failures: 1,
    });
    expect(after("rate_limited", { retryAfter: "999999999" })).toEqual({ inMs: 24 * hour, failures: 1 });
    // Told to slow down again on the extra try: the next one is not within the hour.
    expect(after("rate_limited", { retryAfter: "60", failures: 1 })).toEqual({ inMs: 50 * minute, failures: 2 });
    expect(after("rate_limited", { retryAfter: "60", failures: 2 })).toEqual({ inMs: 110 * minute, failures: 3 });
    expect(after("rate_limited", { retryAfter: "36000", failures: 2 })).toEqual({ inMs: 10 * hour, failures: 3 });
  });

  it("backs off from an hour to a day while the receiver is down or out of reach", () => {
    for (const result of ["unavailable", "unreachable"] as const) {
      const waits = [0, 1, 2, 3, 4, 5, 6, 50].map((failures) => after(result, { failures }).inMs / minute);
      // Each is ten minutes short of 1, 2, 4, 8, 16 and 24 hours, so that it is over at the cron's next run.
      expect(waits).toEqual([50, 110, 230, 470, 950, 1430, 1430, 1430]);
      expect(after(result, { failures: 2 }).failures).toBe(3);
    }
  });
});

describe.each(testDialects)("the scheduled version report on %s", (dialect) => {
  let db: TestDatabase;
  let env: Env;
  let now: number;
  let random: number;
  let waits: number[];
  /** What the receiver answers: a status with headers, or "down" for no answer at all. */
  let answer: { status: number; headers?: Record<string, string> } | "down";
  let sent: Array<{ url: string; init: RequestInit; body: string }>;
  let beforeSend: (() => Promise<unknown>) | null;
  const api = createApi(() => env);
  const path = "/api/system/version-report";
  const row = () => db.get<Record<string, any>>("SELECT * FROM instance_version_report");
  const database = () => (dialect === "postgres" ? "postgresql" : "d1");

  /** One run of the cron's step at the test's time, with its wait recorded instead of waited. */
  const run = (target: Env = env) =>
    sendScheduledVersionReportUseCase({
      ...createVersionReportPorts(target),
      clock: { now: () => new Date(now).toISOString() },
      random: () => random,
      wait: async (ms) => {
        waits.push(ms);
        await beforeSend?.();
      },
    });
  /** Says yes through the API and makes the first report due at `now`. */
  const consent = async () => {
    const { body } = await api("PUT", path, { enabled: true });
    await db.exec(`UPDATE instance_version_report SET next_send_at = '${new Date(now).toISOString()}'`);
    return body.instanceId as string;
  };
  const dueIn = async () => Date.parse((await row())?.next_send_at) - now;

  beforeEach(async () => {
    now = Date.parse("2027-01-02T10:00:00.000Z");
    random = 0.5;
    waits = [];
    answer = { status: 204 };
    sent = [];
    beforeSend = null;
    vi.stubGlobal("fetch", async (input: string | URL | Request, init: RequestInit = {}) => {
      const url = String(input instanceof Request ? input.url : input);
      sent.push({ url, init, body: String(init.body ?? "") });
      if (answer === "down") throw new TypeError("network down");
      return new Response(null, { status: answer.status, headers: answer.headers });
    });
    db = await createTestDatabase(dialect);
    env = {
      ...db.env,
      APP_VERSION: "v1.2.3",
      BUILD_ID: build,
      UPDATE_CHANNEL: "stable",
      UPDATE_CHECK: "off",
      VERSION_REPORT_URL: destination,
    } as Env;
    await signIn(env);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("sends nothing before an admin said yes: no request, no id, no record", async () => {
    expect(await run()).toBe("off");
    now += 30 * 24 * hour;
    expect(await run()).toBe("off");
    await runScheduledWork(env);
    expect(sent).toEqual([]);
    expect(waits).toEqual([]);
    expect(await row()).toBeUndefined();

    // A recorded no is the same.
    await api("PUT", path, { enabled: false });
    now += 30 * 24 * hour;
    expect(await run()).toBe("off");
    expect(sent).toEqual([]);
    expect(await row()).toMatchObject({ choice: "off", instance_id: null, next_send_at: null, last_attempt_at: null });
  });

  it("stops at once when the yes is withdrawn: nothing more is sent or retried", async () => {
    await consent();
    answer = { status: 503 };
    expect(await run()).toBe("unavailable");
    expect(sent).toHaveLength(1);
    // A retry is pending when the admin says no.
    await api("PUT", path, { enabled: false });
    for (let passed = 0; passed < 72; passed += 1) {
      now += hour;
      expect(await run()).toBe("off");
    }
    expect(sent).toHaveLength(1);
    expect(await row()).toMatchObject({ choice: "off", next_send_at: null });
  });

  it("does not send when the yes is withdrawn while the run waits its turn", async () => {
    await consent();
    beforeSend = () => api("PUT", path, { enabled: false });
    expect(await run()).toBe("off");
    expect(waits).toHaveLength(1);
    expect(sent).toEqual([]);
    expect(await row()).toMatchObject({ choice: "off", next_send_at: null, last_attempt_at: null });
  });

  it("sends nothing without a destination, with one that is not https, or when forced off", async () => {
    await consent();
    const blocked: Array<Partial<Env>> = [
      { VERSION_REPORT_URL: undefined },
      { VERSION_REPORT_URL: "" },
      { VERSION_REPORT_URL: "http://reports.example/v1/instances/ping" },
      { VERSION_REPORT_URL: "https://user:pw@reports.example/ping" },
      { VERSION_REPORT_URL: "https://reports.example/ping?token=1" },
      { VERSION_REPORT: "off" },
      { VERSION_REPORT: "OFF" },
      { VERSION_REPORT: "false" },
      { BUILD_ID: undefined },
      { BUILD_ID: "not-a-build" },
      { APP_VERSION: "dev" },
      { APP_VERSION: "v1.2.3-beta.1" },
      { UPDATE_CHANNEL: undefined },
      { AUTH_MODE: "managed", MANAGED_INSTANCE_ID: "inst_a" },
    ];
    const before = await row();
    vi.spyOn(Math, "random").mockReturnValue(0);
    for (const change of blocked) {
      const target = { ...env, ...change } as Env;
      now += 48 * hour;
      expect(await run(target), JSON.stringify(change)).toBe("blocked");
      await runScheduledWork(target);
    }
    expect(sent).toEqual([]);
    // Nothing was claimed, scheduled or recorded either.
    expect(await row()).toEqual(before);
    // The update check's switch is another one: with it off, the report still goes.
    expect(await run({ ...env, UPDATE_CHECK: "off" } as Env)).toBe("sent");
    expect(sent).toHaveLength(1);
  });

  it("sends exactly the six fields of the contract, from the running Worker, and nothing with them", async () => {
    const instanceId = await consent();
    expect(await run()).toBe("sent");
    expect(sent).toHaveLength(1);
    const [request] = sent;
    expect(request?.url).toBe(destination);
    expect(request?.init.method).toBe("POST");
    expect(request?.init.redirect).toBe("manual");
    expect(request?.init.signal).toBeInstanceOf(AbortSignal);
    expect([...new Headers(request?.init.headers).entries()]).toEqual([["content-type", "application/json"]]);
    const body = JSON.parse(request?.body ?? "");
    expect(body).toEqual({
      schemaVersion: 1,
      instanceId,
      version: "1.2.3",
      build,
      database: database(),
      releaseChannel: "stable",
    });
    expect(Object.keys(body)).toHaveLength(6);
    expect(violations(instancePingSchema, body)).toEqual([]);
    expect(new TextEncoder().encode(request?.body).length).toBeLessThanOrEqual(1024);
    // Nothing about who or where: no address, host, email or organization.
    for (const secret of ["pf.test", "owner@example.com", "ws_demo", "ProjectFlare"]) {
      expect(`${request?.url} ${request?.body}`).not.toContain(secret);
    }
    // What the screen showed beforehand is what went out.
    expect((await api("GET", path)).body).toMatchObject({ payload: body, lastResult: "sent", sending: true });

    // A build between releases on the other channel reports the version it was built from.
    now += 48 * hour;
    await run({ ...env, APP_VERSION: `1.3.0+${build}`, UPDATE_CHANNEL: "edge" } as Env);
    expect(JSON.parse(sent[1]?.body ?? "")).toEqual({ ...body, version: "1.3.0", releaseChannel: "edge" });
    expect(violations(instancePingSchema, JSON.parse(sent[1]?.body ?? ""))).toEqual([]);
  });

  it("sends the new id after the admin asked for one", async () => {
    const first = await consent();
    const renewed = (await api("POST", `${path}/instance-id`, {})).body.instanceId;
    expect(await run()).toBe("sent");
    expect(JSON.parse(sent[0]?.body ?? "").instanceId).toBe(renewed);
    expect(sent[0]?.body).not.toContain(first);
  });

  it("reports once a day at a time of its own, however often the cron runs", async () => {
    // The yes at 10:00 with a random half: the first report is due twelve hours later, not at once.
    const half = vi.spyOn(Math, "random").mockReturnValue(0.5);
    const asked = Date.now();
    const chosen = await api("PUT", path, { enabled: true });
    half.mockRestore();
    expect(Date.parse(chosen.body.nextSendAt) - asked).toBeGreaterThanOrEqual(12 * hour);
    expect(Date.parse(chosen.body.nextSendAt) - Date.now()).toBeLessThanOrEqual(12 * hour);
    await db.exec(`UPDATE instance_version_report SET next_send_at = '${new Date(now + 12 * hour).toISOString()}'`);

    const sentAt: number[] = [];
    const results = new Set<string>();
    const randoms = [0.9, 0.1, 0.5, 0.75];
    for (let passed = 0; passed < 24 * 4; passed += 1) {
      const result = await run();
      results.add(result);
      if (result === "sent") {
        sentAt.push((now - Date.parse("2027-01-02T10:00:00.000Z")) / hour);
        random = randoms[sentAt.length % randoms.length] ?? 0.5;
      }
      now += hour;
    }
    // One a day, and the gaps differ: 24 hours give or take three, on the cron's hours.
    expect([...results].sort()).toEqual(["not_due", "sent"]);
    expect(sentAt).toHaveLength(4);
    expect(sent).toHaveLength(4);
    const gaps = sentAt.slice(1).map((at, index) => at - (sentAt[index] ?? 0));
    for (const gap of gaps) {
      expect(gap).toBeGreaterThanOrEqual(21);
      expect(gap).toBeLessThanOrEqual(28);
    }
    expect(new Set(gaps).size).toBeGreaterThan(1);
    // The run that sends waits a random part of five minutes first, so not every installation sends on the hour.
    expect(waits).toHaveLength(4);
    expect(new Set(waits).size).toBeGreaterThan(1);
    for (const wait of waits) {
      expect(wait).toBeGreaterThanOrEqual(0);
      expect(wait).toBeLessThan(5 * minute);
    }
    expect(await row()).toMatchObject({ last_result: "sent", failures: 0 });
  });

  it("sends one report when several crons run at the same moment", async () => {
    await consent();
    const results = await Promise.all([run(), run(), run(), run(), run()]);
    expect(results.filter((result) => result === "sent")).toHaveLength(1);
    expect(results.filter((result) => result === "taken" || result === "not_due")).toHaveLength(4);
    expect(sent).toHaveLength(1);
    // And none from a run that starts while the first still waits its turn.
    now += 25 * hour;
    beforeSend = async () => {
      beforeSend = null;
      expect(await run()).toBe("not_due");
    };
    expect(await run()).toBe("sent");
    expect(sent).toHaveLength(2);
  });

  it("takes up a report again whose run died before it finished", async () => {
    await consent();
    beforeSend = () => Promise.reject(new Error("the isolate is gone"));
    await expect(run()).rejects.toThrow("the isolate is gone");
    beforeSend = null;
    expect(sent).toEqual([]);
    // Held for half an hour, then due again: the next hourly run sends it.
    expect(await dueIn()).toBe(30 * minute);
    now += 20 * minute;
    expect(await run()).toBe("not_due");
    now += 40 * minute;
    expect(await run()).toBe("sent");
    expect(sent).toHaveLength(1);
  });

  it.each([400, 413, 405])(
    "does not send the same body again after a %i, and waits for the next day",
    async (status) => {
      await consent();
      answer = { status };
      expect(await run()).toBe("rejected");
      expect(await row()).toMatchObject({ last_result: "rejected", failures: 0, last_sent_at: null });
      expect(await dueIn()).toBe(24 * hour);
      for (let passed = 0; passed < 23; passed += 1) {
        now += hour;
        expect(await run()).toBe("not_due");
      }
      expect(sent).toHaveLength(1);
      expect((await api("GET", path)).body).toMatchObject({ lastResult: "rejected", lastSentAt: null });
    },
  );

  it("tries once more after a 429, when Retry-After is over, and not again within the hour", async () => {
    await consent();
    answer = { status: 429, headers: { "retry-after": "60" } };
    expect(await run()).toBe("rate_limited");
    expect(await dueIn()).toBe(minute);
    now += 59 * 1000;
    expect(await run()).toBe("not_due");
    // The extra try, told the same: the one after it is not within the hour, however often the cron runs.
    now += 1000;
    expect(await run()).toBe("rate_limited");
    expect(sent).toHaveLength(2);
    expect(await row()).toMatchObject({ last_result: "rate_limited", failures: 2 });
    for (let passed = 0; passed < 49; passed += 1) {
      now += minute;
      expect(await run()).toBe("not_due");
    }
    expect(sent).toHaveLength(2);
    // When the receiver takes it, the failures are forgotten.
    now += hour;
    answer = { status: 204 };
    expect(await run()).toBe("sent");
    expect(await row()).toMatchObject({ last_result: "sent", failures: 0 });
    expect(await dueIn()).toBe(24 * hour);
  });

  it("waits at least 60 seconds after a 429 without a usable Retry-After, and as long as a longer one asks", async () => {
    await consent();
    answer = { status: 429 };
    expect(await run()).toBe("rate_limited");
    expect(await dueIn()).toBe(minute);
    await db.exec("DELETE FROM instance_version_report");
    await consent();
    answer = { status: 429, headers: { "retry-after": "7200" } };
    expect(await run()).toBe("rate_limited");
    expect(await dueIn()).toBe(2 * hour);
  });

  it.each([
    ["a 503", { status: 503 }, "unavailable"],
    ["no answer", "down", "unreachable"],
  ] as const)("backs off after %s, up to once a day", async (_name, response, result) => {
    await consent();
    answer = response;
    const waited: number[] = [];
    for (let attempt = 0; attempt < 8; attempt += 1) {
      expect(await run()).toBe(result);
      const wait = await dueIn();
      waited.push(wait / minute);
      // Not a moment sooner.
      now += wait - 1000;
      expect(await run()).toBe("not_due");
      now += 1000;
    }
    expect(waited).toEqual([50, 110, 230, 470, 950, 1430, 1430, 1430]);
    expect(sent).toHaveLength(8);
    expect(await row()).toMatchObject({ last_result: result, failures: 8, last_sent_at: null });
    answer = { status: 204 };
    expect(await run()).toBe("sent");
    expect(await row()).toMatchObject({ failures: 0 });
  });

  it("gives up on an answer that does not come in time", async () => {
    await consent();
    vi.stubGlobal("fetch", (_input: unknown, init: RequestInit = {}) => {
      sent.push({ url: destination, init, body: String(init.body ?? "") });
      // Never answers: only the request's own timeout ends it.
      return new Promise((_resolve, reject) => {
        if (init.signal?.aborted) reject(init.signal.reason);
        init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });
    });
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      expect(ms).toBe(5000);
      return AbortSignal.abort(new DOMException("timed out", "TimeoutError"));
    });
    expect(await run()).toBe("unreachable");
    expect(sent).toHaveLength(1);
    expect(await dueIn()).toBe(50 * minute);
  });

  it("never follows a redirect: the body goes to the configured address only", async () => {
    await consent();
    answer = { status: 307, headers: { location: "https://elsewhere.example/collect" } };
    expect(await run()).toBe("redirected");
    expect(sent.map((request) => request.url)).toEqual([destination]);
    expect(sent[0]?.init.redirect).toBe("manual");
    expect(await row()).toMatchObject({ last_result: "redirected", failures: 0, last_sent_at: null });
    // Not tried again until the next day.
    expect(await dueIn()).toBe(24 * hour);
    now += 12 * hour;
    expect(await run()).toBe("not_due");
    expect(JSON.stringify(await row())).not.toContain("elsewhere");
  });

  it("runs as the cron's last step, and its failure stops nothing", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const instanceId = (await api("PUT", path, { enabled: true })).body.instanceId;
    // Due at once (the random part is 0), and sent by the cron itself.
    answer = "down";
    await expect(runScheduledWork(env)).resolves.toBeUndefined();
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0]?.body ?? "").instanceId).toBe(instanceId);
    expect(await row()).toMatchObject({ last_result: "unreachable", failures: 1 });
    // The hourly cron again, right away: the retry is not due.
    await runScheduledWork(env);
    expect(sent).toHaveLength(1);
    // The app works as before.
    expect((await api("GET", "/api/me")).status).toBe(200);
    expect((await api("GET", path)).body).toMatchObject({ choice: "on", lastResult: "unreachable" });

    // A read-only instance does no background work, this included.
    await db.exec("DELETE FROM instance_version_report");
    await api("PUT", path, { enabled: true });
    await api("PUT", "/api/system/state", { state: "read_only" });
    await runScheduledWork(env);
    expect(sent).toHaveLength(1);
  });

  it("says in the diagnostics what really leaves: the version report only while it is sent", async () => {
    const telemetry = async (target: Env = env) => {
      const previous = env;
      env = target;
      const { body } = await api("GET", "/api/system/diagnostics");
      env = previous;
      return body.telemetry;
    };
    expect(await telemetry()).toBe("none");
    await api("PUT", path, { enabled: false });
    expect(await telemetry()).toBe("none");
    await api("PUT", path, { enabled: true });
    expect(await telemetry()).toBe("version-report");
    expect(await telemetry({ ...env, VERSION_REPORT_URL: undefined } as Env)).toBe("none");
    expect(await telemetry({ ...env, VERSION_REPORT: "off" } as Env)).toBe("none");
    expect(await telemetry({ ...env, BUILD_ID: undefined } as Env)).toBe("none");
    await api("PUT", path, { enabled: false });
    expect(await telemetry()).toBe("none");
    // The report says the state and nothing else: no id, no destination.
    const { body } = await api("GET", "/api/system/diagnostics");
    expect(JSON.stringify(body)).not.toContain("reports.example");
    expect(JSON.stringify(body)).not.toContain((await row())?.instance_id);
    expect(sent).toEqual([]);
  });
});
