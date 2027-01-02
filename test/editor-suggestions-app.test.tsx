// @vitest-environment jsdom

/**
 * Suggestions while writing in the app: `#` offers the project's tasks from its cached list (no request), a project's
 * key and `-` (`WEB-`) that project's tasks from the tasks the reader can see across projects (asked for once typing
 * pauses), and `@` in a new comment the people who can see the project, written as findMentions reads them. What is
 * chosen renders as a link to the task.
 */
// First, so the editor loads with what it needs of the DOM (see the file).
import "./support/editor-dom";
import { findMentions } from "../packages/core/src/domain/inbox";
import { findTaskReferences } from "../packages/core/src/domain/task-reference";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "@/app/app";
import { preloadApp, people, resetApp, responses, setOverrides, stubAppApi } from "./support/app";
import { editorText, lexicalEditorOf, typeInEditor } from "./support/editor";
import { settle } from "./support/wait";

beforeAll(preloadApp, 60_000);

const projects = responses["/api/workspaces/ws_demo/projects"] as Record<string, unknown>[];
const [mvp] = projects;
const [first, second] = responses["/api/projects/prj_1/tasks"] as ({ id: string } & Record<string, unknown>)[];
const listed = [
  { ...first, number: 1, task_key: "MVP-1" },
  { ...second, number: 2, task_key: "MVP-2" },
  { ...second, id: "tsk_12", title: "ログイン画面を作る", number: 12, task_key: "MVP-12", parent_task_id: null },
  { ...second, id: "tsk_20", title: "Login API", number: 20, task_key: "MVP-20", parent_task_id: null },
];

const webTasks = [
  { ...second, id: "tsk_web_7", project_id: "prj_2", title: "Landing page", status: "done", status_name: "Done" },
  { ...second, id: "tsk_web_8", project_id: "prj_2", title: "Pricing page", status: "todo", status_name: "Todo" },
].map((task, index) => ({ ...task, number: 7 + index, task_key: `WEB-${7 + index}`, parent_task_id: null }));

const base = {
  "/api/workspaces/ws_demo/projects": [
    { ...mvp, key: "MVP" },
    { ...mvp, id: "prj_2", name: "Website", slug: "website", key: "WEB" },
  ],
  "/api/projects/prj_1/tasks": listed,
  "/api/projects/prj_1/members": people["/api/projects/prj_1/members"],
  "/api/workspaces/ws_demo/tasks": { tasks: [...listed, ...webTasks], truncated: false },
};

/** The reads of everyone's tasks across projects (the command palette's), as asked (the sidebar reads the user's). */
function workspaceTaskReads() {
  return vi
    .mocked(fetch)
    .mock.calls.map(([url]) => String(url))
    .filter((url) => url.startsWith("/api/workspaces/ws_demo/tasks?assignee=any"));
}

async function openCommentBox() {
  window.history.replaceState(null, "", "/projects/mvp/tasks?task=tsk_1");
  render(<App />);
  const panel = await screen.findByRole("dialog", { name: "Design React shell" });
  const root = await within(panel).findByRole("textbox", { name: "Write a comment" });
  root.focus();
  return { root, editor: await lexicalEditorOf(root) };
}

const optionTexts = (list: HTMLElement) =>
  within(list)
    .getAllByRole("option")
    .map((option) => option.textContent);

describe("suggestions while writing", () => {
  beforeEach(() => stubAppApi());
  afterEach(resetApp);

  it("offers the project's tasks after # from its cached list, by number or title, and writes #12", async () => {
    setOverrides(base);
    const { root, editor } = await openCommentBox();

    typeInEditor(editor, "See #");
    const list = await screen.findByRole("listbox", { name: "Tasks" });
    // Newest first, each with its key, title and status.
    expect(optionTexts(list)).toEqual([
      "MVP-20Login APITodo",
      "MVP-12ログイン画面を作るTodo",
      "MVP-2Wire child tasksTodo",
      "MVP-1Design React shellIn Progress",
    ]);

    // Digits are the start of a number.
    typeInEditor(editor, "1");
    await waitFor(() =>
      expect(optionTexts(list)).toEqual(["MVP-1Design React shellIn Progress", "MVP-12ログイン画面を作るTodo"]),
    );
    typeInEditor(editor, "2");
    await waitFor(() => expect(optionTexts(list)).toEqual(["MVP-12ログイン画面を作るTodo"]));
    fireEvent.keyDown(root, { key: "Enter" });
    await waitFor(() => expect(editorText(editor)).toBe("See #12 "));
    expect(screen.queryByRole("listbox", { name: "Tasks" })).toBeNull();

    // Other text is part of the title, in any case or language.
    typeInEditor(editor, "and #ログイン");
    await waitFor(() =>
      expect(optionTexts(screen.getByRole("listbox", { name: "Tasks" }))).toEqual(["MVP-12ログイン画面を作るTodo"]),
    );
    typeInEditor(editor, " ");
    typeInEditor(editor, "#LOGIN");
    await waitFor(() =>
      expect(optionTexts(screen.getByRole("listbox", { name: "Tasks" }))).toEqual(["MVP-20Login APITodo"]),
    );
    typeInEditor(editor, "x");
    expect(await screen.findByText("No matching tasks")).toBeTruthy();

    // Where findTaskReferences takes no reference, nothing is offered.
    typeInEditor(editor, " abc#");
    await settle();
    expect(screen.queryByRole("listbox", { name: "Tasks" })).toBeNull();

    // All from the project's list: nothing was asked for, also once the pause before a search has passed.
    await settle(300);
    expect(workspaceTaskReads()).toEqual([]);
  });

  it("searches another project's tasks after its key once typing pauses, and writes WEB-7", async () => {
    setOverrides(base);
    const { root, editor } = await openCommentBox();

    // A query left before the pause asks for nothing.
    typeInEditor(editor, "WEB-");
    expect(await screen.findByText("Searching…")).toBeTruthy();
    typeInEditor(editor, " ");
    await settle(350);
    expect(workspaceTaskReads()).toEqual([]);

    // A key of no project the reader can see offers nothing.
    typeInEditor(editor, "SEC-");
    await settle();
    expect(screen.queryByRole("listbox", { name: "Tasks" })).toBeNull();
    typeInEditor(editor, " ");

    typeInEditor(editor, "WEB-");
    typeInEditor(editor, "p");
    expect(workspaceTaskReads()).toEqual([]);
    const list = await screen.findByRole("listbox", { name: "Tasks" });
    await waitFor(() => expect(optionTexts(list)).toEqual(["WEB-8Pricing pageTodo", "WEB-7Landing pageDone"]));
    // One read, shared with the command palette, filtered as typing goes on.
    expect(workspaceTaskReads()).toEqual(["/api/workspaces/ws_demo/tasks?assignee=any&status=all&limit=1000"]);
    typeInEditor(editor, "ricing");
    await waitFor(() => expect(optionTexts(list)).toEqual(["WEB-8Pricing pageTodo"]));
    fireEvent.keyDown(root, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("listbox", { name: "Tasks" })).toBeNull());
    expect(editorText(editor)).toBe("WEB- SEC- WEB-pricing");

    typeInEditor(editor, " WEB-7");
    await waitFor(() =>
      expect(optionTexts(screen.getByRole("listbox", { name: "Tasks" }))).toEqual(["WEB-7Landing pageDone"]),
    );
    fireEvent.keyDown(root, { key: "Tab" });
    await waitFor(() => expect(editorText(editor)).toBe("WEB- SEC- WEB-pricing WEB-7 "));
    expect(workspaceTaskReads()).toHaveLength(1);
    expect(findTaskReferences(editorText(editor)).map((reference) => reference.text)).toEqual(["WEB-7"]);
  });

  it("offers the people who can see the project after @ in a new comment, written so the mention notifies", async () => {
    setOverrides(base);
    const { root, editor } = await openCommentBox();

    typeInEditor(editor, "Thanks @");
    const list = await screen.findByRole("listbox", { name: "People" });
    // Not the writer, whom a mention never notifies.
    expect(optionTexts(list)).toEqual(["DDevdev@example.com"]);
    typeInEditor(editor, "de");
    fireEvent.keyDown(root, { key: "Enter" });
    await waitFor(() => expect(editorText(editor)).toBe("Thanks @Dev "));

    const audience = (people["/api/projects/prj_1/members"] as { user_id: string; name: string; email: string }[]).map(
      (member) => ({ userId: member.user_id, name: member.name, email: member.email }),
    );
    expect(findMentions(editorText(editor), audience)).toEqual(["usr_2"]);

    // Not after a Latin letter (an email), as findMentions.
    typeInEditor(editor, "mail me at me@");
    await settle();
    expect(screen.queryByRole("listbox", { name: "People" })).toBeNull();
  });

  it("writes a reference in a wiki page that its preview links to the task", async () => {
    setOverrides({
      ...base,
      "/api/workspaces/ws_demo/tasks/by-key": {
        tasks: [{ id: "tsk_12", project_id: "prj_1", task_key: "MVP-12", title: "ログイン画面を作る", status: "todo" }],
      },
    });
    window.history.replaceState(null, "", "/projects/mvp/wiki?mode=new");
    render(<App />);
    const root = await screen.findByRole("textbox", { name: "Markdown body" });
    root.focus();
    const editor = await lexicalEditorOf(root);

    // The wiki has not read the project's list: its tasks come from the read across projects.
    typeInEditor(editor, "Blocked by #12");
    const list = await screen.findByRole("listbox", { name: "Tasks" });
    await waitFor(() => expect(optionTexts(list)).toEqual(["MVP-12ログイン画面を作るTodo"]));
    // A wiki page notifies nobody: no one is offered after @.
    fireEvent.keyDown(root, { key: "Enter" });
    await waitFor(() => expect(editorText(editor)).toBe("Blocked by #12 "));
    typeInEditor(editor, "@");
    await settle();
    expect(screen.queryByRole("listbox")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    const link = await screen.findByRole("link", { name: "MVP-12" });
    expect(link.getAttribute("href")).toBe("/projects/mvp/tasks/MVP-12");
  });

  it("offers the organization's emoji and others after : and a letter, writing a stamp's name or the emoji", async () => {
    setOverrides({
      ...base,
      "/api/workspaces/ws_demo/custom-emojis": [
        { id: "emj_1", name: "ship-it", image_url: "/api/workspaces/ws_demo/custom-emojis/emj_1/image" },
        { id: "emj_2", name: "parrot-ship", image_url: "/api/workspaces/ws_demo/custom-emojis/emj_2/image" },
        { id: "emj_3", name: "party", image_url: "/api/workspaces/ws_demo/custom-emojis/emj_3/image" },
      ],
    });
    const { root, editor } = await openCommentBox();

    // A colon alone (or after a word) offers nothing.
    typeInEditor(editor, "Note: ");
    await settle();
    expect(screen.queryByRole("listbox", { name: "Emoji" })).toBeNull();

    typeInEditor(editor, ":ship");
    const list = await screen.findByRole("listbox", { name: "Emoji" });
    // The organization's first, those starting with what is typed before the others; then emoji found by name.
    await waitFor(() => expect(optionTexts(list).slice(0, 3)).toEqual([":ship-it:", ":parrot-ship:", "🚢ship"]));
    fireEvent.keyDown(root, { key: "Enter" });
    await waitFor(() => expect(editorText(editor)).toBe("Note: :ship-it: "));

    typeInEditor(editor, ":rocke");
    await waitFor(() => expect(optionTexts(screen.getByRole("listbox", { name: "Emoji" }))[0]).toBe("🚀rocket"));
    fireEvent.keyDown(root, { key: "Enter" });
    await waitFor(() => expect(editorText(editor)).toBe("Note: :ship-it: 🚀 "));
  });
});
