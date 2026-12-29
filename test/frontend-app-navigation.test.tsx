// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";
import { preloadApp, resetApp, stubAppApi, overrides, responses, setOverrides, switchProject } from "./support/app";

beforeAll(preloadApp, 60_000);

describe("React app: the sidebar, the header and moving between projects", () => {
  beforeEach(() => stubAppApi());
  afterEach(resetApp);

  it("lets each person reorder the projects in the sidebar", async () => {
    const first = (responses["/api/workspaces/ws_demo/projects"] as Record<string, unknown>[])[0];
    overrides["/api/workspaces/ws_demo/projects"] = [
      first,
      { ...first, id: "prj_2", name: "Second Project", slug: "second" },
    ];
    render(<App />);

    const list = await screen.findByRole("navigation", { name: "Projects" });
    // The projects themselves, not their chevrons or their pages.
    const names = () =>
      within(list)
        .getAllByRole("button")
        .filter((item) => item.getAttribute("draggable") === "true")
        .map((item) => item.dataset.tip);
    await waitFor(() => expect(names()[1]).toBe("Second Project"));
    const second = within(list).getByRole("button", { name: /^Second Project/ });
    expect(second.getAttribute("aria-keyshortcuts")).toBe("Alt+ArrowUp Alt+ArrowDown");
    fireEvent.keyDown(second, { key: "ArrowUp", altKey: true });

    await waitFor(() => expect(names()[0]).toBe("Second Project"));
    expect(JSON.parse(localStorage.getItem("projectflare.project-order.ws_demo") ?? "[]")).toEqual(["prj_2", "prj_1"]);
    // One project is open at a time: opening another closes the current one.
    expect(within(list).getByRole("group", { name: "Cloudflare Native MVP pages" })).toBeTruthy();
    fireEvent.click(within(list).getByRole("button", { name: "Show the pages of Second Project" }));
    expect(within(list).getByRole("group", { name: "Second Project pages" })).toBeTruthy();
    expect(within(list).queryByRole("group", { name: "Cloudflare Native MVP pages" })).toBeNull();
  });

  it("offers a bottom tab bar for small screens: my tasks, projects, search and the inbox", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP" })).toBeTruthy();
    const bottomBar = screen.getByRole("navigation", { name: "Main menu" });
    // Inside a project, "Projects" is the current tab.
    expect(within(bottomBar).getByRole("button", { name: "Projects" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(within(bottomBar).getByRole("button", { name: "Search" }));
    expect(await screen.findByRole("combobox", { name: "Search or jump to" })).toBeTruthy();
    expect(within(bottomBar).getByRole("button", { name: "Search" }).getAttribute("aria-current")).toBe("page");
    // Going to another page from the tab bar closes the search.
    fireEvent.click(within(bottomBar).getByRole("button", { name: "My tasks" }));
    expect(window.location.pathname).toBe("/my-tasks");
    expect(screen.queryByRole("combobox", { name: "Search or jump to" })).toBeNull();
    fireEvent.click(within(bottomBar).getByRole("button", { name: "Inbox" }));
    expect(window.location.pathname).toBe("/inbox");
  });

  it("lists the projects in the sidebar and their pages as tabs in the header", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP", level: 1 })).toBeTruthy();
    const projects = screen.getByRole("navigation", { name: "Projects" });
    // The current project is open in the sidebar, with its pages under it; the page shown is marked.
    expect(
      within(projects)
        .getByRole("button", { name: "Hide the pages of Cloudflare Native MVP" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    const pages = within(projects).getByRole("group", { name: "Cloudflare Native MVP pages" });
    expect(within(pages).getByRole("button", { name: "Overview" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(within(pages).getByRole("button", { name: "Board" }));
    await waitFor(() => expect(window.location.pathname).toBe("/projects/mvp/board"));
    // Closing it keeps it closed, and marks the project itself as the current one.
    fireEvent.click(within(projects).getByRole("button", { name: "Hide the pages of Cloudflare Native MVP" }));
    expect(within(projects).queryByRole("group", { name: "Cloudflare Native MVP pages" })).toBeNull();
    expect(
      within(projects)
        .getByRole("button", { name: /^Cloudflare Native MVP/ })
        .getAttribute("aria-current"),
    ).toBe("page");
    // Clicking the project opens it again.
    fireEvent.click(within(projects).getByRole("button", { name: /^Cloudflare Native MVP/ }));
    expect(within(projects).getByRole("group", { name: "Cloudflare Native MVP pages" })).toBeTruthy();
    // Search and the pages across projects come first; the project's own pages are tabs in its header.
    expect(
      screen.getByRole("button", { name: /^Search or jump to/ }).compareDocumentPosition(projects) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const tabs = screen.getByRole("navigation", { name: "Project navigation" });
    expect(
      within(tabs)
        .getByRole("button", { name: /Overview/ })
        .getAttribute("aria-current"),
    ).toBe("page");
    expect(screen.getByRole("button", { name: "New project" })).toBeTruthy();
  });

  it("jumps to a task with the command palette (⌘K)", async () => {
    setOverrides({
      "/api/workspaces/ws_demo/tasks": () => ({ tasks: responses["/api/projects/prj_1/tasks"], truncated: false }),
    });
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP", level: 1 })).toBeTruthy();
    fireEvent.keyDown(document, { key: "k", metaKey: true });
    const search = await screen.findByRole("combobox", { name: "Search or jump to" });
    const first = (responses["/api/projects/prj_1/tasks"] as { id: string; title: string }[])[0];
    fireEvent.change(search, { target: { value: first?.title ?? "" } });
    expect(await screen.findByRole("option", { name: new RegExp(first?.title ?? "") })).toBeTruthy();
    fireEvent.keyDown(search, { key: "Enter" });
    await waitFor(() => expect(window.location.pathname).toContain(`/tasks/${first?.id}`));
    expect(screen.queryByRole("combobox", { name: "Search or jump to" })).toBeNull();
  });

  it("opens the selected project from /, and lists every project on /projects", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP", level: 1 })).toBeTruthy();
    await waitFor(() => expect(window.location.pathname).toBe("/projects/mvp"));
    // Projects are picked in the sidebar (or on /projects); they are not among the project's pages.
    expect(
      within(screen.getByRole("navigation", { name: "Project navigation" })).queryByRole("button", {
        name: /Projects/,
      }),
    ).toBeNull();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Main menu" })).getByRole("button", { name: "Projects" }),
    );
    expect(window.location.pathname).toBe("/projects");
    expect(await screen.findByRole("heading", { name: "Projects", level: 1 })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Project navigation" })).toBeNull();
  });

  it("counts each project's open tasks from the server's figures, without loading the tasks", async () => {
    setOverrides({ "/api/workspaces/ws_demo/task-figures": [{ projectId: "prj_1", open: 47, overdue: 2 }] });
    // Outside the project, whose row then shows its count.
    window.history.replaceState(null, "", "/inbox");
    render(<App />);

    const projects = await screen.findByRole("navigation", { name: "Projects" });
    await waitFor(() => expect(projects.textContent).toContain("47"), { timeout: 3000 });
    const urls = vi.mocked(fetch).mock.calls.map(([url]) => String(url));
    expect(urls.some((url) => url.includes("/task-figures?today="))).toBe(true);
    expect(urls.some((url) => url.includes("/api/workspaces/ws_demo/tasks?assignee=any"))).toBe(false);
  });

  it("marks a project with its emoji in the sidebar", async () => {
    const projects = responses["/api/workspaces/ws_demo/projects"] as Array<Record<string, unknown>>;
    setOverrides({
      "/api/workspaces/ws_demo/projects": projects.map((project) =>
        project.id === "prj_1" ? { ...project, icon: "🚀", color: "violet" } : project,
      ),
    });
    window.history.replaceState(null, "", "/inbox");
    render(<App />);

    const items = await screen.findAllByRole("button", { name: /^Cloudflare Native MVP/ });
    expect(items.some((item) => item.textContent?.startsWith("🚀"))).toBe(true);
  });

  it("tells people outside every organization to ask for an invitation", async () => {
    setOverrides({ "/api/workspaces": [] });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "You're not in an organization yet" })).toBeTruthy();
  });

  it("shows only the organization's navigation on pages outside a project", async () => {
    window.history.replaceState(null, "", "/settings");
    render(<App />);

    // The project's pages are not offered: the page clearly belongs to the organization, which is highlighted.
    const organization = within(await screen.findByRole("navigation", { name: "Organization" }));
    expect(organization.getByRole("button", { name: /Organization/ }).getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("navigation", { name: "Project navigation" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New task" })).toBeNull();
    // No project in the list is current, and each leads back into one.
    const projects = await screen.findByRole("navigation", { name: "Projects" });
    expect(within(projects).queryByRole("button", { current: "page" })).toBeNull();
    switchProject("Cloudflare Native MVP");
    expect(window.location.pathname).toBe("/projects/mvp");
    expect(await screen.findByRole("navigation", { name: "Project navigation" })).toBeTruthy();
  });

  it("offers New task only on task pages", async () => {
    window.history.replaceState(null, "", "/projects/mvp/board");
    render(<App />);

    expect(await screen.findByRole("button", { name: "New task" })).toBeTruthy();
    for (const view of [/Wiki/, /^Settings$/]) {
      fireEvent.click(
        within(screen.getByRole("navigation", { name: "Project navigation" })).getByRole("button", { name: view }),
      );
      expect(screen.queryByRole("button", { name: "New task" })).toBeNull();
    }
  });

  it("puts the organization settings at the bottom of the sidebar, apart from the project pages", async () => {
    render(<App />);

    const primary = within(await screen.findByRole("navigation", { name: "Project navigation" }));
    expect(await primary.findByRole("button", { name: /Overview/ })).toBeTruthy();
    expect(primary.queryByRole("button", { name: /Organization/ })).toBeNull();
    fireEvent.click(
      within(screen.getByRole("navigation", { name: "Organization" })).getByRole("button", { name: /Organization/ }),
    );
    expect(window.location.pathname).toBe("/settings");
  });

  it("names projects by slug in URLs, and moves old links with the id to it", async () => {
    window.history.replaceState(null, "", "/projects/prj_1/board?view=compact");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Cloudflare Native MVP", level: 1 })).toBeTruthy();
    await waitFor(() => expect(window.location.pathname).toBe("/projects/mvp/board"));
    expect(window.location.search).toBe("?view=compact");
  });
});
