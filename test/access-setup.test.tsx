// @vitest-environment jsdom

// Right after the deploy button, the Worker has no Cloudflare Access settings: nobody can sign in, and the app says
// how to finish the setup instead of showing an error.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";
import { preloadPages } from "@/app/lazy-page";

// Pages load on demand (lazyPage); compile them once before the tests, so a loaded run does not time out on a
// page that is still being compiled (see automation-ui-render.test.tsx).
beforeAll(() => preloadPages(), 60_000);

describe("Access setup page", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("projectflare.locale", "en");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: "access_not_configured" }), {
            status: 401,
            headers: { "content-type": "application/json" },
          }),
      ),
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("explains how to put Cloudflare Access in front of a fresh deployment", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Set up Cloudflare Access", level: 1 })).toBeTruthy();
    const steps = screen.getAllByRole("listitem");
    expect(steps).toHaveLength(3);
    expect(steps[0]?.textContent).toContain(window.location.host);
    // The variables are required: the Access application is never learned from a sign-in.
    expect(steps[1]?.textContent).toContain("ACCESS_AUD");
    expect(steps[2]?.textContent).toContain("first person to sign in");
    expect(screen.getByRole("link", { name: /setup guide/ }).getAttribute("href")).toContain("docs/setup-browser.md");
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
  });
});
