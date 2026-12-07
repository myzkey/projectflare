import { describe, expect, it, vi } from "vitest";
import { localizeNotification } from "../apps/web/src/shared/notifications/localize-notification";
import { dictionaries, loadPage, type Notification } from "../packages/admin/src";

const notification = (title: string, body: string): Notification =>
  ({
    id: "n1",
    project_id: "p1",
    title,
    body,
    source: "app",
    read_at: null,
    created_at: "2026-12-01 10:00:00",
  }) as Notification;

describe("localizeNotification", () => {
  it("translates the server's English templates", () => {
    expect(localizeNotification(notification("Task created", "Ship docs was created."), dictionaries.ja)).toEqual({
      title: "タスクを作成",
      body: "「Ship docs」を作成しました。",
    });
    expect(
      localizeNotification(notification("Task comment added", "Aki commented on Ship docs."), dictionaries.ja).body,
    ).toBe("Aki さんが「Ship docs」にコメントしました。");
    expect(
      localizeNotification(notification("GitHub PR updated linked task", "Ship docs moved to Review."), dictionaries.ja)
        .body,
    ).toBe("「Ship docs」をレビューに移動しました。");
  });

  it("keeps text it does not recognise", () => {
    expect(localizeNotification(notification("Custom", "Hello"), dictionaries.ja)).toEqual({
      title: "Custom",
      body: "Hello",
    });
  });
});

describe("loadPage", () => {
  it("asks for one extra item to tell whether more remain", async () => {
    const fetchPage = vi.fn(async (limit: number) =>
      Array.from({ length: limit }, (_, index) => ({ id: `c${index}`, created_at: "2026-12-01" })),
    );
    const page = await loadPage(fetchPage, 20);
    expect(fetchPage).toHaveBeenCalledWith(21, null);
    expect(page.items).toHaveLength(20);
    expect(page.hasMore).toBe(true);
  });

  it("continues after the last item shown", async () => {
    const fetchPage = vi.fn(async () => [{ id: "c9", created_at: "2026-11-30" }]);
    const page = await loadPage(fetchPage, 20, { id: "c8", created_at: "2026-12-01" });
    expect(fetchPage).toHaveBeenCalledWith(21, { createdAt: "2026-12-01", id: "c8" });
    expect(page.hasMore).toBe(false);
  });
});
