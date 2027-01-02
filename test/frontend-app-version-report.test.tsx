// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { App } from "@/app/app";
import { preloadApp, reply, resetApp, responses, stubApi } from "./support/app";

beforeAll(preloadApp, 60_000);

const destination = "https://reports.example/v1/instances/ping";
const instanceId = "3f2b8c1e-5d47-4a9b-8e6f-0c1d2a3b4c5d";
const path = "/api/system/version-report";

/** GET /api/system/version-report of an installation that can report and where nobody chose yet. */
const unchosen = {
  choice: null as "on" | "off" | null,
  decidedAt: null,
  blockedBy: null as string | null,
  sending: false,
  destination: destination as string | null,
  instanceId: null as string | null,
  payload: {
    schemaVersion: 1,
    instanceId: null as string | null,
    version: "0.0.6",
    build: "3f2a9c1d0e4b",
    database: "d1",
    releaseChannel: "stable",
  } as Record<string, unknown> | null,
  nextSendAt: null as string | null,
  lastAttemptAt: null as string | null,
  lastResult: null as string | null,
  lastSentAt: null,
};
type Report = typeof unchosen;

describe("the version report", () => {
  let report: Report;
  let status: number;
  /** Every change sent, as "METHOD url body". */
  let calls: string[];
  let onboarded: boolean;

  /** The server's side of the choice: a yes makes the id, a no keeps it. */
  const answer = (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (method !== "GET") calls.push(`${method} ${url} ${String(init?.body ?? "")}`);
    if (url === path && method === "GET") return status === 200 ? reply(report) : reply({ error: "forbidden" }, status);
    if (url === path && method === "PUT") {
      const enabled = JSON.parse(String(init?.body)).enabled === true;
      const id = report.instanceId ?? (enabled ? instanceId : null);
      report = {
        ...report,
        choice: enabled ? "on" : "off",
        sending: enabled && report.blockedBy === null,
        instanceId: id,
        payload: report.payload && { ...report.payload, instanceId: id },
        nextSendAt: enabled ? "2027-01-03T08:15:00.000Z" : null,
      };
      return reply(report);
    }
    if (url === `${path}/instance-id`) {
      const id = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";
      report = { ...report, instanceId: id, payload: report.payload && { ...report.payload, instanceId: id } };
      return reply(report);
    }
    if (url === "/api/workspaces/ws_demo/onboarding") {
      return reply({
        onboarded,
        checklistDismissed: true,
        welcomed: true,
        sampleProjectId: null,
        steps: { project: true, invite: true, updates: null },
      });
    }
    if (url === "/api/workspaces/ws_demo/onboarding/complete") {
      onboarded = true;
      return reply({
        onboarded,
        checklistDismissed: true,
        welcomed: true,
        sampleProjectId: null,
        steps: { project: true, invite: true, updates: null },
      });
    }
    if (method === "POST" && url === "/api/workspaces/ws_demo/projects") {
      return reply({ ...(responses["/api/workspaces/ws_demo/projects"] as object[])[0], id: "prj_new", slug: "new" });
    }
    if (method === "PATCH") return reply({ id: "ws_demo", name: "Acme", email: "local@example.com" });
    return undefined;
  };

  beforeEach(() => {
    localStorage.setItem("projectflare.locale", "en");
    report = structuredClone(unchosen);
    status = 200;
    calls = [];
    onboarded = true;
    stubApi(answer);
  });
  afterEach(resetApp);

  describe("in the system settings", () => {
    const open = async () => {
      window.history.replaceState(null, "", "/settings?tab=system");
      render(<App />);
      return screen.findByRole("heading", { name: "Version report" });
    };
    const toggle = () => screen.findByRole("switch", { name: "Send the version report" });
    /** The body as the screen shows it. */
    const sentBody = () =>
      JSON.parse(
        screen.getByRole("region", { name: "What this installation sends" }).querySelector("pre")?.textContent ?? "",
      );

    it("is off until chosen, and shows what would be sent, where, how often, how long it is kept and how to stop", async () => {
      await open();
      expect(await screen.findByText("Nobody has chosen yet, so it is off. Nothing is sent.")).toBeTruthy();
      expect((await toggle()).getAttribute("aria-checked")).toBe("false");
      expect(screen.getByText(destination)).toBeTruthy();
      expect(screen.getByText("About once every 24 hours")).toBeTruthy();
      expect(screen.getByText(/Deleted 60 days after the last report\..*up to 30 more days/)).toBeTruthy();
      expect(screen.getByText(/Turn it off here at any time/)).toBeTruthy();
      // The body, field for field; the id does not exist before a yes.
      const shown = sentBody();
      expect(shown).toEqual({ ...unchosen.payload, instanceId: "(a random id, made when you turn this on)" });
      expect(Object.keys(shown)).toHaveLength(6);
      expect(screen.queryByText("Instance id")).toBeNull();
      expect(screen.queryByRole("button", { name: "Make a new id" })).toBeNull();
      // Looking sends nothing.
      expect(calls).toEqual([]);
    });

    it("turns on with one switch, then shows the id and the exact body, and turns off again", async () => {
      await open();
      fireEvent.click(await toggle());
      expect(await screen.findByText("On. A report is sent about once a day.")).toBeTruthy();
      expect(await screen.findByText("The version report is on.")).toBeTruthy();
      expect(calls).toEqual([`PUT ${path} {"enabled":true}`]);
      expect((await toggle()).getAttribute("aria-checked")).toBe("true");
      const region = screen.getByRole("region", { name: "What this installation sends" });
      const shown = sentBody();
      expect(shown).toEqual({ ...unchosen.payload, instanceId });
      expect(Object.keys(shown)).toEqual([
        "schemaVersion",
        "instanceId",
        "version",
        "build",
        "database",
        "releaseChannel",
      ]);
      expect(screen.getByText("Instance id")).toBeTruthy();
      expect(screen.getByText("Next report")).toBeTruthy();
      expect(screen.getByText(/It stays the same when you turn the report off and on again/)).toBeTruthy();

      fireEvent.click(screen.getByRole("button", { name: "Make a new id" }));
      expect(await screen.findByText("A new id was made.")).toBeTruthy();
      expect(within(region).getByText(/9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d/)).toBeTruthy();

      fireEvent.click(await toggle());
      expect(await screen.findByText("Off. Nothing is sent.")).toBeTruthy();
      expect(calls).toEqual([
        `PUT ${path} {"enabled":true}`,
        `POST ${path}/instance-id {}`,
        `PUT ${path} {"enabled":false}`,
      ]);
      // The id stays for the next yes.
      expect(screen.getByText("Instance id")).toBeTruthy();
      expect(screen.queryByText("Next report")).toBeNull();
    });

    it("says that nothing can be sent without a destination, and takes no yes", async () => {
      report = { ...report, blockedBy: "no_destination", destination: null };
      await open();
      expect(await screen.findByText(/No destination is configured \(the VERSION_REPORT_URL variable\)/)).toBeTruthy();
      expect(screen.getByText("Not configured")).toBeTruthy();
      expect(((await toggle()) as HTMLButtonElement).disabled).toBe(true);
    });

    it("says so when a yes stands but nothing is sent, and still lets it be turned off", async () => {
      report = { ...report, choice: "on", instanceId, blockedBy: "forced_off", sending: false };
      await open();
      expect(await screen.findByText("On, but nothing is sent at the moment.")).toBeTruthy();
      expect(screen.getByText(/forces the report off with the VERSION_REPORT variable/)).toBeTruthy();
      expect(screen.queryByText("Next report")).toBeNull();
      const control = (await toggle()) as HTMLButtonElement;
      expect(control.disabled).toBe(false);
      fireEvent.click(control);
      expect(await screen.findByText("Off. Nothing is sent.")).toBeTruthy();
      expect(((await toggle()) as HTMLButtonElement).disabled).toBe(true);
    });

    it("says why a deployment without an official build does not report, and shows no body", async () => {
      report = { ...report, blockedBy: "build", payload: null };
      await open();
      expect(await screen.findByText(/has no official build id \(12 hexadecimal characters\)/)).toBeTruthy();
      expect(screen.queryByRole("region", { name: "What this installation sends" })).toBeNull();
      expect(((await toggle()) as HTMLButtonElement).disabled).toBe(true);
    });

    it("shows how the last attempt ended", async () => {
      report = {
        ...report,
        choice: "on",
        sending: true,
        instanceId,
        nextSendAt: "2027-01-03T08:15:00.000Z",
        lastAttemptAt: "2027-01-02T08:00:00.000Z",
        lastResult: "rate_limited",
      };
      await open();
      expect(await screen.findByText(/The receiver asked to wait/)).toBeTruthy();
      expect(screen.getByText("Last attempt")).toBeTruthy();
    });

    it("leaves a managed installation to its provider, and tells other people it is not theirs to see", async () => {
      report = { ...report, blockedBy: "managed" };
      await open();
      expect(await screen.findByText(/Your provider runs this installation/)).toBeTruthy();
      expect(screen.queryByRole("switch", { name: "Send the version report" })).toBeNull();
      resetApp();

      localStorage.setItem("projectflare.locale", "en");
      stubApi(answer);
      status = 403;
      await open();
      expect(
        await screen.findByText("Only owners and admins of the organization set up first can see this setting."),
      ).toBeTruthy();
      expect(screen.queryByRole("switch", { name: "Send the version report" })).toBeNull();
    });
  });

  describe("in the first owner's walk-through", () => {
    const toReportStep = async () => {
      onboarded = false;
      render(<App />);
      expect(await screen.findByRole("heading", { name: "Welcome to ProjectFlare" })).toBeTruthy();
      expect(await screen.findByText("Step 1 of 4")).toBeTruthy();
      fireEvent.change(screen.getByLabelText("Organization name"), { target: { value: "Acme" } });
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      expect(await screen.findByRole("heading", { name: "Create your first project" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Skip" }));
      expect(await screen.findByRole("heading", { name: "Share the running version?" })).toBeTruthy();
      calls = [];
    };

    it("asks with everything shown, and is off unless the owner picks send", async () => {
      await toReportStep();
      expect(screen.getByText("Step 3 of 4")).toBeTruthy();
      expect(screen.getByText(destination)).toBeTruthy();
      expect(screen.getByText("About once every 24 hours")).toBeTruthy();
      expect(screen.getByText(/Deleted 60 days after the last report/)).toBeTruthy();
      expect(screen.getByText(/Turn it off here at any time/)).toBeTruthy();
      expect(screen.getByRole("region", { name: "What this installation sends" }).textContent).toContain(
        '"version": "0.0.6"',
      );
      // "Do not send" is what is selected.
      expect((screen.getByRole("radio", { name: "Do not send" }) as HTMLInputElement).checked).toBe(true);
      expect((screen.getByRole("radio", { name: "Send the version report" }) as HTMLInputElement).checked).toBe(false);
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      expect(await screen.findByRole("heading", { name: "Invite your team" })).toBeTruthy();
      expect(calls).toEqual([`PUT ${path} {"enabled":false}`]);
    });

    it("leaves it unchosen, which is off, when the step is skipped", async () => {
      await toReportStep();
      fireEvent.click(screen.getByRole("radio", { name: "Send the version report" }));
      fireEvent.click(screen.getByRole("button", { name: "Skip" }));
      expect(await screen.findByRole("heading", { name: "Invite your team" })).toBeTruthy();
      expect(calls).toEqual([]);
      expect(report.choice).toBeNull();
    });

    it("turns it on only with an explicit yes", async () => {
      await toReportStep();
      fireEvent.click(screen.getByRole("radio", { name: "Send the version report" }));
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      expect(await screen.findByRole("heading", { name: "Invite your team" })).toBeTruthy();
      expect(calls).toEqual([`PUT ${path} {"enabled":true}`]);
      // Going back shows the step again, with the same count of steps.
      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(await screen.findByRole("heading", { name: "Share the running version?" })).toBeTruthy();
      expect(screen.getByText("Step 3 of 4")).toBeTruthy();
    });

    it.each([
      ["no destination is configured", { blockedBy: "no_destination", destination: null }],
      ["the report is forced off", { blockedBy: "forced_off" }],
      ["the deployment cannot report", { blockedBy: "build", payload: null }],
      ["a provider runs the installation", { blockedBy: "managed" }],
      ["someone already chose", { choice: "off" as const }],
    ])("does not ask when %s", async (_name, change) => {
      report = { ...report, ...change };
      onboarded = false;
      render(<App />);
      expect(await screen.findByRole("heading", { name: "Welcome to ProjectFlare" })).toBeTruthy();
      fireEvent.change(screen.getByLabelText("Organization name"), { target: { value: "Acme" } });
      await waitFor(() => expect(screen.getByText("Step 1 of 3")).toBeTruthy());
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      expect(await screen.findByRole("heading", { name: "Create your first project" })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Skip" }));
      expect(await screen.findByRole("heading", { name: "Invite your team" })).toBeTruthy();
      expect(calls.filter((call) => call.includes(path))).toEqual([]);
    });
  });
});
