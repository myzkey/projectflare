// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";
import { shareableDiagnostics } from "@/features/share-diagnostics/model/shareable-diagnostics";
import { preloadApp, reply, resetApp, stubApi } from "./support/app";

beforeAll(preloadApp, 60_000);

/** GET /api/system/diagnostics as the server answers it, with what it must never answer added on top. */
const report = {
  generatedAt: "2027-01-02T00:00:00.000Z",
  version: "0.0.5",
  build: "111111111111",
  release: "v0.0.5",
  commit: "1".repeat(40),
  channel: "stable",
  authMode: "access",
  database: "d1",
  managed: null,
  readiness: { ready: true, checks: { database: "ok", schema: "ok", bindings: "ok", auth: "ok" } },
  bindings: { db: true, files: true, queue: false },
  telemetry: "none",
  migration: { latest: "0042_last.sql", expected: "0042_last.sql" },
  work: {
    outbox: { pending: 1, retrying: 0, oldestPendingAt: "2027-01-01T00:00:00.000Z" },
    automations: { running: 0, stalled: 0, failedLastDay: 2 },
    queue: { retrying: 0, dead: 0 },
    webhooks: { failed: 0 },
    recurrences: { failedRuns: 0 },
    auditFailuresLastDay: [{ action: "task.update", count: 3, target: "Secret plan" }],
    lastUpdate: { tag: "v0.0.5", status: "deployed", requestedAt: "2026-12-30T00:00:00.000Z", finishedAt: null },
  },
  // Not in the list of what may be shared.
  hostname: "pf.example.com",
  accountId: "cf-account-1",
  readinessDetail: { error: "connect ECONNREFUSED 10.0.0.1" },
};

describe("shareableDiagnostics", () => {
  it("keeps the allowed fields and drops every other one, at any depth", () => {
    const shared = JSON.parse(shareableDiagnostics(report));
    const { hostname: _h, accountId: _a, readinessDetail: _r, ...allowed } = report;
    expect(shared).toEqual({
      ...allowed,
      work: { ...report.work, auditFailuresLastDay: [{ action: "task.update", count: 3 }] },
    });
    expect(shareableDiagnostics(report)).not.toMatch(/Secret plan|example\.com|cf-account|10\.0\.0\.1/);
  });

  it("shares no object or list where a plain value belongs", () => {
    const shared = JSON.parse(shareableDiagnostics({ version: { email: "a@example.com" }, work: "down", x: 1 }));
    expect(shared).toEqual({ version: null, work: null });
  });
});

describe("Diagnostics in the system settings", () => {
  let answer: () => Response;
  const writeText = vi.fn(async (_text: string) => {});
  const reads = () => vi.mocked(fetch).mock.calls.filter(([url]) => String(url) === "/api/system/diagnostics");
  const open = async () => {
    window.history.replaceState(null, "", "/settings?tab=system");
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Show diagnostics" }));
  };

  beforeEach(() => {
    localStorage.setItem("projectflare.locale", "en");
    answer = () => reply(report);
    writeText.mockClear();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    stubApi((url) => (url === "/api/system/diagnostics" ? answer() : undefined));
  });

  afterEach(resetApp);

  it("reads them only when asked, shows what will be copied, and copies exactly that", async () => {
    window.history.replaceState(null, "", "/settings?tab=system");
    render(<App />);
    const show = await screen.findByRole("button", { name: "Show diagnostics" });
    expect(reads()).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Copy diagnostics" })).toBeNull();

    fireEvent.click(show);
    const preview = await screen.findByRole("region", { name: "What will be copied" });
    expect(preview.textContent).toContain('"version": "0.0.5"');
    expect(preview.textContent).toContain('"telemetry": "none"');
    expect(preview.textContent).not.toContain("pf.example.com");

    fireEvent.click(screen.getByRole("button", { name: "Copy diagnostics" }));
    expect(await screen.findByText("Diagnostics copied.")).toBeTruthy();
    expect(writeText).toHaveBeenCalledTimes(1);
    expect(writeText.mock.calls[0]![0]).toBe(shareableDiagnostics(report));
    // Nothing went anywhere but the one read.
    expect(reads()).toHaveLength(1);
    expect(vi.mocked(fetch).mock.calls.every(([url]) => String(url).startsWith("/api/"))).toBe(true);
  });

  it("says when the copy was refused", async () => {
    writeText.mockRejectedValueOnce(new DOMException("Write permission denied."));
    await open();
    fireEvent.click(await screen.findByRole("button", { name: "Copy diagnostics" }));
    expect(await screen.findByText("Could not copy")).toBeTruthy();
    expect(screen.queryByText("Diagnostics copied.")).toBeNull();
  });

  it("says when they could not be read, offers no copy, and reads again on request", async () => {
    answer = () => reply({ error: "internal_error" }, 500);
    await open();
    expect(await screen.findByText("Could not get the diagnostics. Try again.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Copy diagnostics" })).toBeNull();

    answer = () => reply(report);
    fireEvent.click(screen.getByRole("button", { name: "Show diagnostics" }));
    expect(await screen.findByRole("button", { name: "Copy diagnostics" })).toBeTruthy();
    expect(screen.queryByText("Could not get the diagnostics. Try again.")).toBeNull();
  });

  it("tells someone who does not administer the installation that they are not available", async () => {
    answer = () => reply({ error: "forbidden" }, 403);
    await open();
    expect(
      await screen.findByText("Only owners and admins of the organization set up first can see the diagnostics."),
    ).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("button", { name: "Show diagnostics" })).toBeNull());
    expect(screen.queryByRole("button", { name: "Copy diagnostics" })).toBeNull();
  });
});
