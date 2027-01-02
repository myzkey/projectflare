// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import { App } from "@/app/app";
import { notify } from "@/shared/lib";
import { preloadApp, reply, resetApp, responses, setOverrides, stubAppApi } from "./support/app";
import { settle } from "./support/wait";

beforeAll(preloadApp, 60_000);

const [first] = responses["/api/workspaces/ws_demo/projects"] as Array<Record<string, unknown>>;
/** The person's projects once joined: the invitation's project is not the first of them. */
const projects = [first, { ...first, id: "prj_2", name: "Mobile app", slug: "mobile" }];

/** What /api/invite/:token says of an invitation to the signed-in person (local@example.com). */
const invitation = {
  workspace_name: "Acme",
  project_name: "Mobile app",
  project_id: "prj_2",
  email: "local@example.com",
  role: "member",
  project_role: "editor",
  invited_by_name: "Ada",
  expires_at: "2099-01-01T00:00:00.000Z",
  joined: false,
};

describe("React app: an invitation's page (/invite/:token)", () => {
  let reported: MockInstance<typeof notify.error>;
  const requests = (method: string, path: string) =>
    vi.mocked(fetch).mock.calls.filter(([url, init]) => url === path && (init?.method ?? "GET") === method);

  beforeEach(() => {
    stubAppApi();
    reported = vi.spyOn(notify, "error");
    window.history.replaceState(null, "", "/invite/tok_1");
  });
  afterEach(() => {
    resetApp();
    notify.clear();
    vi.restoreAllMocks();
  });

  it("says who invited the person where, and opens the project once the invitation is accepted", async () => {
    setOverrides({
      "/api/workspaces/ws_demo/projects": projects,
      "/api/invite/tok_1": invitation,
      "POST /api/invite/tok_1/accept": { workspace_id: "ws_demo", project_id: "prj_2" },
    });
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Join Acme" })).toBeTruthy();
    expect(screen.getByText("Ada invited you.")).toBeTruthy();
    expect(screen.getByText("You join as local@example.com with the Member role.")).toBeTruthy();
    expect(screen.getByText("You join the project “Mobile app” as Editor.")).toBeTruthy();
    expect(screen.getByText("Signed in as local@example.com")).toBeTruthy();
    const projectReads = requests("GET", "/api/workspaces/ws_demo/projects").length;

    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));
    await waitFor(() => expect(window.location.pathname).toBe("/projects/mobile"));
    expect(requests("POST", "/api/invite/tok_1/accept")).toHaveLength(1);
    expect(await screen.findByRole("heading", { name: "Mobile app" })).toBeTruthy();
    // The person's projects changed: they were read again.
    expect(requests("GET", "/api/workspaces/ws_demo/projects").length).toBeGreaterThan(projectReads);
  });

  it("opens the organization when the invitation names no project", async () => {
    setOverrides({
      "/api/invite/tok_1": { ...invitation, project_id: null, project_name: null, project_role: null },
      "POST /api/invite/tok_1/accept": { workspace_id: "ws_demo", project_id: null },
    });
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Accept invitation" }));
    expect(screen.queryByText(/You join the project/)).toBeNull();
    // The first of the person's projects.
    await waitFor(() => expect(window.location.pathname).toBe("/projects/mvp"));
  });

  it("does not offer to accept an invitation sent to another address", async () => {
    setOverrides({ "/api/invite/tok_1": { ...invitation, email: "ada@example.com" } });
    render(<App />);

    expect(
      await screen.findByText("This invitation is for ada@example.com. Sign in with that email address."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept invitation" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Open" })).toBeNull();
    expect(screen.getByText("Signed in as local@example.com")).toBeTruthy();
  });

  it("takes the signed-in address in any case as the invited one", async () => {
    setOverrides({
      "/api/me": { ...(responses["/api/me"] as object), email: "Local@Example.com" },
      "/api/invite/tok_1": invitation,
    });
    render(<App />);

    expect(await screen.findByRole("button", { name: "Accept invitation" })).toBeTruthy();
    expect(screen.queryByText(/This invitation is for/)).toBeNull();
  });

  it("says so when the person has joined already, and opens the project without accepting again", async () => {
    setOverrides({
      "/api/workspaces/ws_demo/projects": projects,
      "/api/invite/tok_1": { ...invitation, joined: true },
    });
    render(<App />);

    expect(await screen.findByText("You have joined.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept invitation" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    await waitFor(() => expect(window.location.pathname).toBe("/projects/mobile"));
    expect(requests("POST", "/api/invite/tok_1/accept")).toHaveLength(0);
  });

  it("explains a refused accept on the page, once, and lets the person try again", async () => {
    setOverrides({
      "/api/invite/tok_1": invitation,
      "POST /api/invite/tok_1/accept": () => reply({ error: "invitation_not_found" }, 404),
    });
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Accept invitation" }));
    expect(await screen.findByText("The invitation was not found or has expired.")).toBeTruthy();
    await settle();
    // On the page only: not in the toast as well.
    expect(screen.getAllByText("The invitation was not found or has expired.")).toHaveLength(1);
    expect(reported).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe("/invite/tok_1");
    expect(screen.getByRole("button", { name: "Accept invitation" })).toHaveProperty("disabled", false);
  });

  it("says that an invitation it cannot read cannot be used", async () => {
    setOverrides({ "/api/invite/tok_1": () => reply({ error: "invitation_not_found" }, 404) });
    render(<App />);

    expect(await screen.findByRole("heading", { name: "This invitation can't be used" })).toBeTruthy();
    expect(screen.getByText(/It expired, was revoked or was already used/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Accept invitation" })).toBeNull();
  });
});
