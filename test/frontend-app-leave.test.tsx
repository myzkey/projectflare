// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import { App } from "@/app/app";
import { notify } from "@/shared/lib";
import { preloadApp, reply, resetApp, responses, setOverrides, stubAppApi } from "./support/app";
import { settle } from "./support/wait";

beforeAll(preloadApp, 60_000);

describe("React app: leaving the organization from the personal settings", () => {
  let reported: MockInstance<typeof notify.error>;
  let confirmed: MockInstance<typeof window.confirm>;
  const leaves = () =>
    vi
      .mocked(fetch)
      .mock.calls.filter(([url, init]) => url === "/api/workspaces/ws_demo/leave" && init?.method === "POST");
  /** What the toast was given that is not the mocked API's own noise (a page's 404). */
  const told = () => reported.mock.calls.map(([error]) => error).filter((error) => typeof error === "string");

  /** Opens the personal settings and presses Leave; `agreed` answers the question it asks. */
  async function leave(agreed: boolean) {
    confirmed = vi.spyOn(window, "confirm").mockReturnValue(agreed);
    window.history.replaceState(null, "", "/account");
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Leave" }));
  }

  beforeEach(() => {
    stubAppApi();
    reported = vi.spyOn(notify, "error");
  });
  afterEach(() => {
    resetApp();
    notify.clear();
    vi.restoreAllMocks();
  });

  it("asks first, naming the organization, and sends nothing when the answer is no", async () => {
    await leave(false);
    expect(confirmed).toHaveBeenCalledTimes(1);
    expect(confirmed).toHaveBeenCalledWith(
      "Leave Demo Workspace? You can no longer open its projects until someone invites you again.",
    );
    await settle();
    expect(leaves()).toHaveLength(0);
    expect(window.location.pathname).toBe("/account");
    expect(screen.getByRole("button", { name: "Leave" })).toHaveProperty("disabled", false);
  });

  it("tells the organization's only owner to make someone else an owner, once, and stays", async () => {
    setOverrides({ "POST /api/workspaces/ws_demo/leave": () => reply({ error: "last_owner" }, 409) });
    await leave(true);

    expect(
      await screen.findByText("You are the organization's only owner. Make someone else an owner first."),
    ).toBeTruthy();
    await settle();
    expect(leaves()).toHaveLength(1);
    expect(told()).toEqual(["You are the organization's only owner. Make someone else an owner first."]);
    // Not the request's own error as well.
    expect(reported.mock.calls.filter(([error]) => (error as { code?: string })?.code === "last_owner")).toEqual([]);
    expect(window.location.pathname).toBe("/account");
    expect(screen.getByRole("button", { name: "Leave" })).toHaveProperty("disabled", false);
  });

  it("explains another refusal in the members' words", async () => {
    setOverrides({ "POST /api/workspaces/ws_demo/leave": () => reply({ error: "forbidden" }, 403) });
    await leave(true);

    expect(await screen.findByText("You don't have permission to do this.")).toBeTruthy();
    expect(told()).toEqual(["You don't have permission to do this."]);
    expect(window.location.pathname).toBe("/account");
  });

  it("leaves: the person's organizations are read again and the settings are left", async () => {
    let left = false;
    setOverrides({
      "POST /api/workspaces/ws_demo/leave": () => {
        left = true;
        return new Response(null, { status: 204 });
      },
      // No organization is left to the person.
      "/api/workspaces": () => (left ? [] : responses["/api/workspaces"]),
    });
    await leave(true);

    await waitFor(() => expect(leaves()).toHaveLength(1));
    await waitFor(() => expect(window.location.pathname).toBe("/"));
    expect(await screen.findByRole("heading", { name: "You're not in an organization yet" })).toBeTruthy();
    expect(told()).toEqual([]);
  });
});
