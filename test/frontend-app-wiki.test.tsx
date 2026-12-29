// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";
import { preloadApp, resetApp, stubAppApi, setOverrides } from "./support/app";

beforeAll(preloadApp, 60_000);

describe("React app: the wiki", () => {
  beforeEach(() => stubAppApi());
  afterEach(resetApp);

  it("shows a wiki page's title once and keeps the slug in the advanced settings", async () => {
    window.history.replaceState(null, "", "/projects/mvp/wiki");
    render(<App />);

    // The body opens with "# Architecture", the same as the title: it is not repeated.
    const heading = await screen.findByRole("heading", { name: "Architecture" });
    expect(heading.tagName).toBe("H2");
    expect(screen.getAllByRole("heading", { name: "Architecture" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "New task" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const slug = (await screen.findByRole("textbox", { name: "slug" })) as HTMLInputElement;
    expect(slug.value).toBe("architecture");
    expect(slug.closest("details")?.open).toBe(false);
    // The editor holds the body without the H1 that repeats the title field.
    await waitFor(() => expect(document.querySelector('input[name="body_markdown"]')).not.toBeNull());
    expect(document.querySelector<HTMLInputElement>('input[name="body_markdown"]')?.value).toBe("");
    expect(screen.queryByRole("heading", { name: "Architecture" })).toBeNull();
  });

  it("draws a wiki page's children only when it is open, and opens the way to the page being read", async () => {
    const summary = (id: string, title: string, parent: string | null = null) => ({
      id,
      parent_page_id: parent,
      title,
      revision: 1,
    });
    setOverrides({
      "/api/projects/prj_1/wiki": [
        summary("wiki_1", "Architecture"),
        summary("wiki_2", "Guides"),
        summary("wiki_3", "Setup", "wiki_2"),
        summary("wiki_4", "Local setup", "wiki_3"),
        summary("wiki_5", "Notes", "wiki_1"),
      ],
      "/api/wiki/wiki_4": { ...summary("wiki_4", "Local setup", "wiki_3"), body_markdown: "Steps." },
      "/api/wiki/wiki_4/revisions": [],
    });
    window.history.replaceState(null, "", "/projects/mvp/wiki?wiki=wiki_4");
    render(<App />);

    await screen.findByRole("heading", { name: "Local setup" });
    const list = screen.getByRole("navigation", { name: "Pages" });
    // The page being read shows, with the pages above it open…
    expect(within(list).getByRole("button", { name: "Local setup" }).getAttribute("aria-current")).toBe("page");
    expect(within(list).getByRole("button", { name: "Pages under Guides" }).getAttribute("aria-expanded")).toBe("true");
    expect(within(list).getByRole("button", { name: "Pages under Setup" }).getAttribute("aria-expanded")).toBe("true");
    // …and the other pages' children are not drawn until they are opened.
    const architecture = within(list).getByRole("button", { name: "Pages under Architecture" });
    expect(architecture.getAttribute("aria-expanded")).toBe("false");
    expect(within(list).queryByRole("button", { name: "Notes" })).toBeNull();
    fireEvent.click(architecture);
    expect(architecture.getAttribute("aria-expanded")).toBe("true");
    expect(within(list).getByRole("button", { name: "Notes" })).not.toBeNull();

    // Closing a page above the open one is kept: its children leave the list.
    fireEvent.click(within(list).getByRole("button", { name: "Pages under Guides" }));
    expect(within(list).queryByRole("button", { name: "Setup" })).toBeNull();
    expect(within(list).queryByRole("button", { name: "Local setup" })).toBeNull();
  });

  it("reads a wiki revision's body only when its changes are opened", async () => {
    const revision = (id: string, number: number) => ({
      id,
      wiki_page_id: "wiki_1",
      author_name: "Local User",
      created_at: `2026-06-1${number}T00:00:00.000Z`,
      revision_number: number,
    });
    setOverrides({
      "/api/wiki/wiki_1/revisions": [revision("rev_2", 2), revision("rev_1", 1)],
      "/api/wiki/wiki_1/revisions/rev_2": { ...revision("rev_2", 2), body_markdown: "kept line\nnew line" },
      "/api/wiki/wiki_1/revisions/rev_1": { ...revision("rev_1", 1), body_markdown: "kept line\nold line" },
    });
    window.history.replaceState(null, "", "/projects/mvp/wiki");
    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: /History 2/ }));
    const fetched = () =>
      vi
        .mocked(fetch)
        .mock.calls.map(([input]) => String(input))
        .filter((url) => url.includes("/revisions/"));
    expect(fetched()).toEqual([]);
    fireEvent.click(screen.getAllByRole("button", { name: "Changes" })[0]);
    const diff = await screen.findByLabelText("Changes from the previous version");
    await waitFor(() => expect(diff.textContent).toContain("new line"));
    expect(diff.textContent).toContain("old line");
    expect(fetched().sort()).toEqual([
      expect.stringContaining("/api/wiki/wiki_1/revisions/rev_1"),
      expect.stringContaining("/api/wiki/wiki_1/revisions/rev_2"),
    ]);
  });

  it("starts a new wiki page from a built-in template, chosen or from ?template=", async () => {
    window.history.replaceState(null, "", "/projects/mvp/wiki?mode=new");
    render(<App />);

    const template = await screen.findByRole("combobox", { name: "Template" });
    expect(
      within(template)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual([
      "Blank",
      "Meeting notes",
      "ADR (decision record)",
      "Procedure",
      "Retrospective",
      "Specification",
      "Incident report",
    ]);
    fireEvent.change(template, { target: { value: "retrospective" } });
    const title = screen.getByRole("textbox", { name: "Page title" }) as HTMLInputElement;
    expect(title.value).toMatch(/^Retrospective \d{4}-\d{2}-\d{2}$/);
    await waitFor(() =>
      expect(document.querySelector<HTMLInputElement>('input[name="body_markdown"]')?.value).toContain(
        "## What went well",
      ),
    );
    // Typing makes it the user's page: the choice goes away.
    fireEvent.change(screen.getByRole("textbox", { name: "Page title" }), { target: { value: "Retro, sprint 12" } });
    expect(screen.queryByRole("combobox", { name: "Template" })).toBeNull();

    cleanup();
    window.history.replaceState(null, "", "/projects/mvp/wiki?mode=new&template=adr");
    render(<App />);
    expect(await screen.findByRole("combobox", { name: "Template" })).toHaveProperty("value", "adr");
    expect(screen.getByRole("textbox", { name: "Page title" })).toHaveProperty("value", "ADR: ");
    cleanup();
    window.history.replaceState(null, "", "/projects/mvp/wiki?mode=new&template=unknown");
    render(<App />);
    expect(await screen.findByRole("combobox", { name: "Template" })).toHaveProperty("value", "");
    expect(screen.getByRole("textbox", { name: "Page title" })).toHaveProperty("value", "");
  });
});
