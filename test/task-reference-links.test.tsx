// @vitest-environment jsdom

/**
 * Task references (#12, PF-3) in a task's description, its comments and wiki pages: links to the tasks the reader
 * can see, named by their keys; the rest stays as written. Tasks of the project come from its cached list; the others
 * from one lookup per document (GET /api/workspaces/:id/tasks/by-key).
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";
import { preloadApp, resetApp, responses, setOverrides, stubAppApi } from "./support/app";

beforeAll(preloadApp, 60_000);

const projects = responses["/api/workspaces/ws_demo/projects"] as Record<string, unknown>[];
const [mvp] = projects;
const listed = (responses["/api/projects/prj_1/tasks"] as ({ id: string } & Record<string, unknown>)[]).map(
  (task, index) => ({
    ...task,
    number: index + 1,
    task_key: `MVP-${index + 1}`,
  }),
);

/** The projects as the reader sees them: theirs (key MVP) and another one (key WEB); none with the key SEC. */
const base = {
  "/api/workspaces/ws_demo/projects": [
    { ...mvp, key: "MVP" },
    { ...mvp, id: "prj_2", name: "Website", slug: "website", key: "WEB" },
  ],
  "/api/projects/prj_1/tasks": listed,
};

const webTask = {
  id: "tsk_web_7",
  project_id: "prj_2",
  task_key: "WEB-7",
  title: "Landing page",
  status: "done",
  status_name: "Done",
  status_is_done: 1,
};

/** The by-key lookups made, as the keys they asked for. */
function lookups() {
  return vi
    .mocked(fetch)
    .mock.calls.map(([url]) => String(url))
    .filter((url) => url.startsWith("/api/workspaces/ws_demo/tasks/by-key"))
    .map((url) => new URL(url, "http://pf.test").searchParams.get("keys"));
}

describe("task references in Markdown", () => {
  beforeEach(() => stubAppApi());
  afterEach(resetApp);

  it("links references in a wiki page with one lookup, and leaves the rest as written", async () => {
    setOverrides({
      ...base,
      "/api/wiki/wiki_1": {
        id: "wiki_1",
        project_id: "prj_1",
        title: "Architecture",
        slug: "architecture",
        body_markdown: [
          "See #2, WEB-7 and MVP-99; SEC-1 is not ours.",
          "",
          "Not these: `#1`, [link #1](https://example.com), https://example.com/#1, abc#1.",
          "",
          "```",
          "#2 in code",
          "```",
        ].join("\n"),
        updated_at: "2026-06-11T00:00:00.000Z",
      },
      "/api/workspaces/ws_demo/tasks/by-key": {
        tasks: [
          { id: "tsk_2", project_id: "prj_1", task_key: "MVP-2", title: "Wire child tasks", status: "todo" },
          webTask,
        ],
      },
    });
    window.history.replaceState(null, "", "/projects/mvp/wiki");
    render(<App />);

    const own = await screen.findByRole("link", { name: "MVP-2" });
    expect(own.getAttribute("href")).toBe("/projects/mvp/tasks/MVP-2");
    expect(own.getAttribute("title")).toBe("Wire child tasks\nStatus: Todo");
    const other = screen.getByRole("link", { name: "WEB-7" });
    expect(other.getAttribute("href")).toBe("/projects/website/tasks/WEB-7");
    expect(other.getAttribute("title")).toBe("Landing page\nStatus: Done");
    // A task in a done status is struck through, as GitHub shows closed issues.
    expect(other.hasAttribute("data-reference-done")).toBe(true);
    // A number no task has, and a key of no project the reader can see, stay as written.
    const page = own.closest("p") as HTMLElement;
    expect(page.textContent).toBe("See MVP-2, WEB-7 and MVP-99; SEC-1 is not ours.");
    expect(within(page).queryByRole("link", { name: "MVP-99" })).toBeNull();
    // Code, links and URLs are not references.
    expect(screen.getByText("#2 in code")).toBeTruthy();
    expect(screen.getByRole("link", { name: "link #1" }).getAttribute("href")).toBe("https://example.com");
    expect(screen.queryByRole("link", { name: "MVP-1" })).toBeNull();
    // One lookup for the page: the keys of projects the reader can see (SEC is none of them), sorted.
    expect(lookups()).toEqual(["MVP-2,MVP-99,WEB-7"]);

    // A plain click moves to the task in the app.
    fireEvent.click(other);
    await waitFor(() => expect(window.location.pathname).toBe("/projects/website/tasks/WEB-7"));
  });

  it("links a task's description and comments from the project's list, with no lookup for its own tasks", async () => {
    setOverrides({
      ...base,
      "/api/projects/prj_1/tasks": listed.map((task) =>
        task.id === "tsk_1" ? { ...task, description: "Follows #2 and MVP-9." } : task,
      ),
      "/api/tasks/tsk_1/timeline": [
        {
          kind: "comment",
          at: "2026-06-12T10:00:00.000Z",
          comment: {
            id: "cmt_1",
            task_id: "tsk_1",
            author_user_id: "usr_1",
            author_name: "Local User",
            body: "Blocked by #2 and WEB-7",
            created_at: "2026-06-12 10:00:00",
            updated_at: "2026-06-12 10:00:00",
          },
        },
      ],
      "/api/workspaces/ws_demo/tasks/by-key": { tasks: [webTask] },
    });
    window.history.replaceState(null, "", "/projects/mvp/tasks?task=tsk_1");
    render(<App />);

    const panel = await screen.findByRole("dialog", { name: "Design React shell" });
    const description = within(panel).getByRole("region", { name: "Description" });
    const own = await within(description).findByRole("link", { name: "MVP-2" });
    expect(own.getAttribute("title")).toBe("Wire child tasks\nStatus: Todo");
    expect(description.textContent).toContain("Follows MVP-2 and MVP-9.");
    const activity = within(panel).getByRole("list", { name: "Activity" });
    expect(await within(activity).findByRole("link", { name: "WEB-7" })).toBeTruthy();
    expect(within(activity).getByRole("link", { name: "MVP-2" }).getAttribute("href")).toBe(
      "/projects/mvp/tasks/MVP-2",
    );
    // The project's tasks come from its list (MVP-9 is none of them); only the other project's key is looked up.
    expect(lookups()).toEqual(["WEB-7"]);
  });

  it("shows the organization's emoji named in text as their images, and leaves other names as written", async () => {
    const stamp = {
      id: "emj_1",
      workspace_id: "ws_demo",
      name: "ship-it",
      reaction: "custom:emj_1",
      image_url: "/api/workspaces/ws_demo/custom-emojis/emj_1/image",
      content_type: "image/png",
      byte_size: 64,
      created_by_user_id: "usr_1",
      created_by_name: "Local User",
      created_at: "2026-06-12 09:00:00",
    };
    setOverrides({
      ...base,
      "/api/workspaces/ws_demo/custom-emojis": [stamp],
      "/api/projects/prj_1/tasks": listed.map((task) =>
        task.id === "tsk_1" ? { ...task, description: "Ready :ship-it: for #2, not :nope: nor `:ship-it:`" } : task,
      ),
    });
    window.history.replaceState(null, "", "/projects/mvp/tasks?task=tsk_1");
    render(<App />);

    const panel = await screen.findByRole("dialog", { name: "Design React shell" });
    const description = within(panel).getByRole("region", { name: "Description" });
    const image = await within(description).findByRole("img", { name: ":ship-it:" });
    expect(image.getAttribute("src")).toBe(stamp.image_url);
    expect(image.getAttribute("title")).toBe(":ship-it:");
    // Task references still link; a name of no emoji, and code, stay as written.
    expect(within(description).getByRole("link", { name: "MVP-2" })).toBeTruthy();
    expect(within(description).getAllByRole("img")).toHaveLength(1);
    expect(description.textContent).toContain("not :nope: nor :ship-it:");
    // Emoji names are not looked up as tasks.
    expect(lookups()).toEqual([]);
  });
});
