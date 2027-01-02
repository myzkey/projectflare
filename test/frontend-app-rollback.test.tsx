// @vitest-environment jsdom

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, type MockInstance, vi } from "vitest";
import { App } from "@/app/app";
import { notify } from "@/shared/lib";
import { preloadApp, reply, resetApp, responses, setOverrides, stubAppApi } from "./support/app";
import { settle } from "./support/wait";

beforeAll(preloadApp, 60_000);

/** An answer the test gives when it chooses to. */
function held() {
  let answer = (_response: Response) => {};
  const response = new Promise<Response>((resolve) => {
    answer = resolve;
  });
  return { response, answer };
}

const tasks = responses["/api/projects/prj_1/tasks"] as Array<Record<string, unknown>>;

/**
 * The project's task list, whose reads after the first wait for `finish`: until then, what the page shows after a
 * refused change is what the app put back by itself, not what it read again.
 */
function listReadOnce() {
  let reads = 0;
  let finish = () => {};
  const later = new Promise<void>((resolve) => {
    finish = resolve;
  });
  return { read: () => (reads++ === 0 ? tasks : later.then(() => tasks)), finish };
}

describe("React app: a change shown at once that the server refuses", () => {
  let reported: MockInstance<typeof notify.error>;
  /** How many times the refusal was put in the app's toast. */
  const notices = (code: string) =>
    reported.mock.calls.filter(([error]) => (error as { code?: string } | undefined)?.code === code).length;

  beforeEach(() => {
    stubAppApi();
    reported = vi.spyOn(notify, "error");
  });
  afterEach(() => {
    resetApp();
    notify.clear();
    vi.restoreAllMocks();
  });

  it("puts a card dropped on another board column back, with one notice", async () => {
    const patch = held();
    const list = listReadOnce();
    setOverrides({ "/api/projects/prj_1/tasks": list.read, "PATCH /api/tasks/tsk_1": () => patch.response });
    window.history.replaceState(null, "", "/projects/mvp/board");
    render(<App />);

    const store = new Map<string, string>();
    const dataTransfer = {
      types: [] as string[],
      setData(type: string, value: string) {
        store.set(type, value);
        this.types.push(type);
      },
      getData: (type: string) => store.get(type) ?? "",
      dropEffect: "",
      effectAllowed: "",
    };
    const column = (name: string) => screen.getByRole("region", { name });
    const card = within(await screen.findByRole("region", { name: "In Progress" })).getByRole("article");
    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.dragOver(column("Done"), { dataTransfer });
    fireEvent.drop(column("Done"), { dataTransfer });
    // Shown in its new column before the server has answered.
    expect(await within(column("Done")).findByRole("button", { name: "Design React shell" })).toBeTruthy();
    expect(within(column("In Progress")).queryByRole("article")).toBeNull();

    patch.answer(reply({ error: "forbidden" }, 403));
    expect(await within(column("In Progress")).findByRole("button", { name: "Design React shell" })).toBeTruthy();
    expect(within(column("Done")).queryByRole("article")).toBeNull();
    expect(await screen.findByText("You don't have permission to do this.")).toBeTruthy();
    // Still so, and said once, when the list has been read again.
    list.finish();
    await settle(50);
    expect(within(column("In Progress")).getByRole("button", { name: "Design React shell" })).toBeTruthy();
    expect(notices("forbidden")).toBe(1);
  });

  it("puts a task's status back on its own page, with one notice", async () => {
    const patch = held();
    const list = listReadOnce();
    setOverrides({ "/api/projects/prj_1/tasks": list.read, "PATCH /api/tasks/tsk_1": () => patch.response });
    window.history.replaceState(null, "", "/projects/mvp/tasks/tsk_1");
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Design React shell" })).toBeTruthy();
    const status = () => screen.getByRole("combobox", { name: "Status" }) as unknown as HTMLSelectElement;
    await waitFor(() => expect(status().value).toBe("in_progress"));
    fireEvent.change(status(), { target: { value: "done" } });
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledWith("/api/tasks/tsk_1", expect.anything()));
    expect(status().value).toBe("done");

    patch.answer(reply({ error: "task_not_found" }, 404));
    await waitFor(() => expect(status().value).toBe("in_progress"));
    expect(await screen.findByText("This task no longer exists.")).toBeTruthy();
    list.finish();
    await settle(50);
    expect(status().value).toBe("in_progress");
    expect(notices("task_not_found")).toBe(1);
  });

  it("puts the tasks changed together back, with one notice", async () => {
    const patch = held();
    const list = listReadOnce();
    setOverrides({
      "/api/projects/prj_1/tasks": list.read,
      "PATCH /api/projects/prj_1/tasks": () => patch.response,
    });
    window.history.replaceState(null, "", "/projects/mvp/tasks");
    render(<App />);

    fireEvent.click(await screen.findByRole("checkbox", { name: "Select “Design React shell”" }));
    const row = () => screen.getByText("Design React shell").closest("tr") as HTMLElement;
    expect(within(row()).getByText("In Progress")).toBeTruthy();
    const bar = screen.getByRole("region", { name: "Change the selected tasks" });
    fireEvent.change(within(bar).getByRole("combobox", { name: "Status" }), { target: { value: "todo" } });
    expect(await within(row()).findByText("Todo")).toBeTruthy();
    expect(
      JSON.parse(String(vi.mocked(fetch).mock.calls.find(([, init]) => init?.method === "PATCH")?.[1]?.body)),
    ).toEqual({ taskIds: ["tsk_1"], patch: { status: "todo" } });

    patch.answer(reply({ error: "forbidden" }, 403));
    expect(await within(row()).findByText("In Progress")).toBeTruthy();
    expect(within(row()).queryByText("Todo")).toBeNull();
    expect(await screen.findByText("You don't have permission to do this.")).toBeTruthy();
    // Said once, and not as a success, when the list has been read again.
    list.finish();
    await settle(50);
    expect(screen.queryByText(/^Updated /)).toBeNull();
    expect(notices("forbidden")).toBe(1);
  });

  describe("on My tasks", () => {
    const mine = { ...tasks[0], status_is_done: 0, project_name: "Cloudflare Native MVP" };

    it("unticks a task marked done, with one notice", async () => {
      const patch = held();
      setOverrides({
        "/api/workspaces/ws_demo/tasks": { tasks: [mine], truncated: false },
        "PATCH /api/tasks/tsk_1": () => patch.response,
      });
      window.history.replaceState(null, "", "/my-tasks");
      render(<App />);

      const box = () => screen.getByRole("checkbox", { name: "Mark done: Design React shell" }) as HTMLInputElement;
      await screen.findByRole("checkbox", { name: "Mark done: Design React shell" });
      // Usable once the project's statuses are in.
      await waitFor(() => expect(box().disabled).toBe(false));
      fireEvent.click(box());
      expect(box().checked).toBe(true);
      await waitFor(() =>
        expect(vi.mocked(fetch)).toHaveBeenCalledWith(
          "/api/tasks/tsk_1",
          expect.objectContaining({ method: "PATCH", body: JSON.stringify({ status: "done" }) }),
        ),
      );

      patch.answer(reply({ error: "forbidden" }, 403));
      await waitFor(() => expect(box().checked).toBe(false));
      expect(box().disabled).toBe(false);
      expect(await screen.findByText("You don't have permission to do this.")).toBeTruthy();
      expect(notices("forbidden")).toBe(1);
    });

    it("puts a task's status and priority back, each with one notice", async () => {
      const status = held();
      const priority = held();
      const answers = [status, priority];
      setOverrides({
        "/api/workspaces/ws_demo/tasks": { tasks: [mine], truncated: false },
        "PATCH /api/tasks/tsk_1": () => answers.shift()?.response,
      });
      window.history.replaceState(null, "", "/my-tasks");
      render(<App />);

      const select = (name: string) => screen.getByRole("combobox", { name }) as unknown as HTMLSelectElement;
      const patches = () => vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "PATCH");
      await waitFor(() => expect(select("Status").value).toBe("in_progress"));
      fireEvent.change(select("Status"), { target: { value: "todo" } });
      await waitFor(() => expect(patches()).toHaveLength(1));
      expect(select("Status").value).toBe("todo");
      status.answer(reply({ error: "forbidden" }, 403));
      await waitFor(() => expect(select("Status").value).toBe("in_progress"));
      expect(await screen.findByText("You don't have permission to do this.")).toBeTruthy();
      expect(notices("forbidden")).toBe(1);

      fireEvent.change(select("Priority"), { target: { value: "low" } });
      await waitFor(() => expect(patches()).toHaveLength(2));
      expect(select("Priority").value).toBe("low");
      priority.answer(reply({ error: "task_not_found" }, 404));
      await waitFor(() => expect(select("Priority").value).toBe("high"));
      expect(notices("task_not_found")).toBe(1);
    });
  });
});
