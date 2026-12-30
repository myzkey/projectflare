// @vitest-environment jsdom

/**
 * What an automation did, said as an automation's in Korean: a person's sentences there end the name with 님이
 * ("홍길동 님이 …"), which would make the automation a person ("자동화 님이"). Notifications and the task's history
 * say an automation's assignment and changes apart; a person's keep 님이.
 */
import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { App } from "@/app/app";
import { preloadApp, resetApp, setOverrides, stubAppApi } from "./support/app";

beforeAll(preloadApp, 60_000);

const notification = {
  id: "ntf_1",
  workspace_id: "ws_demo",
  kind: "assigned",
  project_id: "prj_1",
  project_name: "Cloudflare Native MVP",
  project_slug: "mvp",
  task_id: "tsk_1",
  task_title: "Design React shell",
  task_key: "MVP-3",
  comment_id: null,
  excerpt: null,
  read_at: null,
  created_at: "2026-06-12T10:00:00.000Z",
};

const event = (
  id: string,
  field: string,
  actor: { actor_type: string; actor_user_id: string | null; actor_name: string | null },
) => ({
  kind: "event",
  at: "2026-06-12T09:59:00.000Z",
  event: {
    id,
    task_id: "tsk_1",
    project_id: "prj_1",
    field,
    old_value: field === "created" ? null : "todo",
    new_value: field === "created" ? null : "done",
    ...actor,
    source: actor.actor_type === "automation" ? "automation" : "ui",
    operation_id: `op_${id}`,
    automation_depth: 0,
    occurred_at: "2026-06-12T09:59:00.000Z",
  },
});

describe("an automation's doings in Korean", () => {
  beforeEach(() => {
    stubAppApi();
    localStorage.setItem("projectflare.locale", "ko");
  });
  afterEach(resetApp);

  it("says an automation's assignment without a person's 님이, and keeps it for a person's", async () => {
    setOverrides({
      "/api/workspaces/ws_demo/inbox": {
        items: [
          { ...notification, id: "ntf_auto", actor_user_id: null, actor_name: null },
          { ...notification, id: "ntf_person", task_key: "MVP-4", actor_user_id: "usr_2", actor_name: "김민수" },
        ],
        unread_count: 2,
        has_more: false,
      },
    });
    window.history.replaceState(null, "", "/inbox");
    render(<App />);

    expect(await screen.findByText("자동화 실행으로 MVP-3 작업이 나에게 할당되었습니다")).toBeTruthy();
    expect(screen.getByText("김민수 님이 MVP-4 작업을 나에게 할당했습니다")).toBeTruthy();
    expect(screen.queryByText(/자동화 님이/)).toBeNull();
  });

  it("says an automation's changes in the task's history without a person's 님이", async () => {
    setOverrides({
      "/api/tasks/tsk_1/timeline": [
        event("evt_1", "created", { actor_type: "user", actor_user_id: "usr_2", actor_name: "김민수" }),
        event("evt_2", "status", { actor_type: "automation", actor_user_id: null, actor_name: null }),
      ],
    });
    window.history.replaceState(null, "", "/projects/mvp/tasks?task=tsk_1");
    render(<App />);

    const activity = await screen.findByRole("list", { name: "활동" });
    const rows = await within(activity).findAllByRole("listitem");
    const texts = rows.map((row) => row.textContent ?? "");
    expect(texts.some((text) => text.includes("김민수 님이 작업 생성"))).toBe(true);
    expect(texts.some((text) => text.includes("자동화 실행으로 상태 변경"))).toBe(true);
    expect(texts.some((text) => text.includes("자동화 님이"))).toBe(false);
  });
});
