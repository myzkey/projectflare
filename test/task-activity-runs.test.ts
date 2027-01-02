import { describe, expect, it } from "vitest";
import type { TaskEvent, TaskTimelineItem } from "../packages/admin/src/types";
import { channelActor, entriesOf, netChanges } from "../apps/web/src/widgets/task-detail/ui/task-timeline";

let serial = 0;
function event(field: string, at: string, extra: Partial<TaskEvent> = {}): TaskEvent {
  serial += 1;
  return {
    id: `evt_${serial}`,
    task_id: "tsk_1",
    project_id: "prj_1",
    field,
    old_value: null,
    new_value: null,
    actor_user_id: "usr_1",
    actor_type: "user",
    source: "ui",
    operation_id: `op_${serial}`,
    automation_depth: 0,
    occurred_at: at,
    ...extra,
  };
}
// The timeline comes newest first.
const items = (...events: TaskEvent[]): TaskTimelineItem[] =>
  events.map((item) => ({ kind: "event" as const, at: item.occurred_at, event: item })).reverse();

describe("activity runs", () => {
  it("puts one person's changes within ten minutes of each other in one entry, counting the saves", () => {
    const entries = entriesOf(
      items(
        event("created", "2026-12-22T01:00:00Z"),
        event("due_on", "2026-12-22T01:28:00Z"),
        event("due_on", "2026-12-22T01:35:00Z"),
        event("starts_on", "2026-12-22T01:44:00Z"),
        // Past ten minutes: a new entry.
        event("status", "2026-12-22T02:00:00Z"),
      ),
    );
    expect(entries.map((entry) => (entry.kind === "change" ? [entry.events.length, entry.operations] : null))).toEqual([
      [1, 1],
      [3, 3],
      [1, 1],
    ]);
  });

  it("keeps another person's change, and a comment, between runs apart", () => {
    const comment: TaskTimelineItem = {
      kind: "comment",
      at: "2026-12-22T01:05:00Z",
      comment: { id: "cmt_1" } as never,
    };
    const newestFirst = [
      { kind: "event" as const, at: "2026-12-22T01:06:00Z", event: event("status", "2026-12-22T01:06:00Z") },
      comment,
      {
        kind: "event" as const,
        at: "2026-12-22T01:04:00Z",
        event: event("status", "2026-12-22T01:04:00Z", { actor_user_id: "usr_2" }),
      },
      { kind: "event" as const, at: "2026-12-22T01:00:00Z", event: event("status", "2026-12-22T01:00:00Z") },
    ];
    expect(entriesOf(newestFirst).map((entry) => entry.kind)).toEqual(["change", "change", "comment", "change"]);
  });

  it("shows each field once, from its first value to its last", () => {
    const changes = netChanges([
      event("due_on", "2026-12-22T01:28:00Z", { old_value: "2027-01-11", new_value: "2027-02-26" }),
      event("starts_on", "2026-12-22T01:29:00Z", { old_value: null, new_value: "2026-12-19" }),
      event("due_on", "2026-12-22T01:30:00Z", { old_value: "2027-02-26", new_value: "2027-01-15" }),
    ]);
    expect(changes.map((change) => [change.field, change.old_value, change.new_value])).toEqual([
      ["due_on", "2027-01-11", "2027-01-15"],
      ["starts_on", null, "2026-12-19"],
    ]);
  });

  it("names what made a change no person made, and nothing for a person's", () => {
    const at = "2026-12-22T01:00:00Z";
    // A webhook's delivery and a recurrence record no user (actor_type "system").
    expect(channelActor(event("created", at, { actor_user_id: null, actor_type: "system", source: "webhook" }))).toBe(
      "webhook",
    );
    expect(
      channelActor(event("created", at, { actor_user_id: null, actor_type: "system", source: "automation" })),
    ).toBe("automation");
    expect(
      channelActor(event("status", at, { actor_user_id: null, actor_type: "automation", source: "automation" })),
    ).toBe("automation");
    // A person, whatever the way in, and a person who can no longer be named.
    expect(channelActor(event("status", at))).toBeNull();
    expect(channelActor(event("status", at, { actor_type: "token", source: "mcp" }))).toBeNull();
    expect(channelActor(event("status", at, { actor_user_id: null, source: "api" }))).toBeNull();
  });

  it("keeps a webhook's changes and a recurrence's apart, and each one's own together", () => {
    const system = (source: TaskEvent["source"], at: string) =>
      event("status", at, { actor_user_id: null, actor_type: "system", source });
    const entries = entriesOf(
      items(
        system("webhook", "2026-12-22T01:00:00Z"),
        system("webhook", "2026-12-22T01:01:00Z"),
        system("automation", "2026-12-22T01:02:00Z"),
      ),
    );
    expect(entries.map((entry) => (entry.kind === "change" ? entry.events.map((item) => item.source) : null))).toEqual([
      ["webhook", "webhook"],
      ["automation"],
    ]);
  });
});
