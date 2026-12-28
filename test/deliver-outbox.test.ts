import { describe, expect, it, vi } from "vitest";
import {
  dispatchOutboxesUseCase,
  dispatchOutboxUseCase,
  processOutboxUseCase,
  redeliverOutboxUseCase,
} from "../packages/core/src/application/usecases/deliver-outbox";
import { outboxBackoffMs, outboxLeaseMs, outboxRetentionMs } from "../packages/core/src/domain/outbox";
import type { OutboxDispatch, OutboxEntry, OutboxRepository } from "../packages/core/src/ports/outbox";
import type { OutboxQueueMessage } from "../packages/core/src/ports/queue";
import type { TaskFollowUpPorts } from "../packages/core/src/ports/task-flow";

type Row = {
  attempts: number;
  work: OutboxEntry["work"];
  availableAt: number;
  dispatchedAt: number | null;
  processedAt: number | null;
  leaseUntil: number | null;
  lastError: string | null;
};

/** The outbox as the SQL adapter keeps it, in memory. */
function memoryOutbox(clock: { now: number }) {
  const rows = new Map<string, Row>();
  const add = (id: string, row: Partial<Row> = {}) =>
    rows.set(id, {
      attempts: 0,
      work: { type: "task.changed", projectId: "p1", taskId: "t1", events: [] },
      availableAt: clock.now,
      dispatchedAt: null,
      processedAt: null,
      leaseUntil: null,
      lastError: null,
      ...row,
    });
  const time = (now?: Date) => now?.getTime() ?? clock.now;
  const repository: OutboxRepository = {
    async find(id) {
      const row = rows.get(id);
      if (!row) return null;
      const processedAt = row.processedAt === null ? null : new Date(row.processedAt).toISOString();
      return { id, attempts: row.attempts, processedAt, work: row.work };
    },
    async markDispatched(id, now) {
      const row = rows.get(id);
      if (row && row.dispatchedAt === null) Object.assign(row, { dispatchedAt: time(now), lastError: null });
    },
    async markAllDispatched(ids, now) {
      for (const id of ids) await repository.markDispatched(id, now);
    },
    async markAttemptFailed(id, error, now) {
      const row = rows.get(id);
      if (!row || row.processedAt !== null) return;
      const attempts = row.attempts + 1;
      Object.assign(row, {
        attempts,
        dispatchedAt: null,
        availableAt: time(now) + outboxBackoffMs(attempts),
        lastError: error,
      });
    },
    async claim(id, now) {
      const row = rows.get(id);
      if (!row || row.processedAt !== null || (row.leaseUntil !== null && row.leaseUntil >= time(now))) return false;
      row.leaseUntil = time(now) + outboxLeaseMs;
      return true;
    },
    async finish(id, now) {
      const row = rows.get(id);
      if (row)
        Object.assign(row, { processedAt: time(now), dispatchedAt: time(now), leaseUntil: null, lastError: null });
    },
    async release(id, error) {
      const row = rows.get(id);
      if (row) Object.assign(row, { leaseUntil: null, lastError: error });
    },
    async listDue(now, limit) {
      return [...rows]
        .filter(([, row]) => row.dispatchedAt === null && row.processedAt === null && row.availableAt <= now.getTime())
        .sort(([a, x], [b, y]) => x.availableAt - y.availableAt || a.localeCompare(b))
        .slice(0, limit)
        .map(([id]) => id);
    },
    async deleteProcessedBefore(before) {
      for (const [id, row] of rows) if (row.processedAt !== null && row.processedAt < before.getTime()) rows.delete(id);
    },
  };
  return { rows, add, repository };
}

/** The follow-ups' first step reads the task: failing it fails the work, a missing task ends it. */
function followUps(fail: () => boolean) {
  const findById = vi.fn(async () => {
    if (fail()) throw new Error("work failed");
    return null;
  });
  return { ports: { automation: { flow: { tasks: { findById } } } } as unknown as TaskFollowUpPorts, findById };
}

const quietLog = { error: () => {} };

function queueDispatch(fails: () => boolean, batchSize = 100) {
  const sent: OutboxQueueMessage[][] = [];
  const dispatch: OutboxDispatch = {
    kind: "queue",
    batchSize,
    send: async (message) => {
      if (fails()) throw new Error("queue unavailable");
      sent.push([message]);
    },
    sendBatch: async (messages) => {
      if (fails()) throw new Error("queue unavailable");
      sent.push(messages);
    },
  };
  return { dispatch, sent };
}

describe("processing an outbox row", () => {
  it("does the work once, and leaves a row done or held by another worker alone", async () => {
    const clock = { now: Date.parse("2026-12-29T00:00:00Z") };
    const outbox = memoryOutbox(clock);
    outbox.add("obx_1");
    const work = followUps(() => false);
    await processOutboxUseCase("obx_1", { outbox: outbox.repository, followUps: work.ports });
    await processOutboxUseCase("obx_1", { outbox: outbox.repository, followUps: work.ports });
    expect(work.findById).toHaveBeenCalledTimes(1);
    expect(outbox.rows.get("obx_1")).toMatchObject({ processedAt: clock.now, leaseUntil: null });

    outbox.add("obx_2", { leaseUntil: clock.now + 1000 });
    await processOutboxUseCase("obx_2", { outbox: outbox.repository, followUps: work.ports });
    expect(work.findById).toHaveBeenCalledTimes(1);
    await processOutboxUseCase("missing", { outbox: outbox.repository, followUps: work.ports });
    expect(work.findById).toHaveBeenCalledTimes(1);
  });

  it("gives the row back and throws when the work fails, so it can be tried again", async () => {
    const clock = { now: Date.parse("2026-12-29T00:00:00Z") };
    const outbox = memoryOutbox(clock);
    outbox.add("obx_1");
    let failing = true;
    const work = followUps(() => failing);
    const ports = { outbox: outbox.repository, followUps: work.ports };
    await expect(processOutboxUseCase("obx_1", ports)).rejects.toThrow("work failed");
    expect(outbox.rows.get("obx_1")).toMatchObject({ processedAt: null, leaseUntil: null, lastError: "work failed" });

    failing = false;
    await processOutboxUseCase("obx_1", ports);
    expect(outbox.rows.get("obx_1")).toMatchObject({ processedAt: clock.now, lastError: null });
  });

  it("marks a row of another type done without work, and fails one whose payload cannot be read", async () => {
    const outbox = memoryOutbox({ now: Date.now() });
    outbox.add("obx_other", { work: null });
    outbox.add("obx_bad", { work: "unreadable" });
    const work = followUps(() => false);
    const ports = { outbox: outbox.repository, followUps: work.ports };
    await processOutboxUseCase("obx_other", ports);
    expect(outbox.rows.get("obx_other")?.processedAt).not.toBeNull();
    await expect(processOutboxUseCase("obx_bad", ports)).rejects.toThrow("unreadable");
    expect(outbox.rows.get("obx_bad")).toMatchObject({ processedAt: null, leaseUntil: null });
    expect(work.findById).not.toHaveBeenCalled();
  });
});

describe("dispatching outbox rows", () => {
  it("sends a row to the queue and marks it sent; a failed send is kept for later, and nothing throws", async () => {
    const clock = { now: Date.now() };
    const outbox = memoryOutbox(clock);
    outbox.add("obx_1");
    outbox.add("obx_2");
    let fails = false;
    const queue = queueDispatch(() => fails);
    const ports = { outbox: outbox.repository, dispatch: queue.dispatch, log: quietLog };
    await dispatchOutboxUseCase("obx_1", ports);
    expect(queue.sent).toEqual([[{ type: "outbox.dispatch", id: "obx_1" }]]);
    expect(outbox.rows.get("obx_1")?.dispatchedAt).not.toBeNull();

    fails = true;
    await dispatchOutboxUseCase("obx_2", ports);
    await dispatchOutboxUseCase(null, ports);
    expect(outbox.rows.get("obx_2")).toMatchObject({
      attempts: 1,
      dispatchedAt: null,
      lastError: "queue unavailable",
    });
    expect(outbox.rows.get("obx_2")!.availableAt).toBeGreaterThan(clock.now);
  });

  it("without a queue, does the work here, and a failure is counted, not thrown", async () => {
    const outbox = memoryOutbox({ now: Date.now() });
    outbox.add("obx_1");
    const work = followUps(() => true);
    const dispatch: OutboxDispatch = {
      kind: "inline",
      process: (id) => processOutboxUseCase(id, { outbox: outbox.repository, followUps: work.ports }),
    };
    const log = { error: vi.fn() };
    await dispatchOutboxUseCase("obx_1", { outbox: outbox.repository, dispatch, log });
    expect(work.findById).toHaveBeenCalledTimes(1);
    expect(outbox.rows.get("obx_1")).toMatchObject({ attempts: 1, processedAt: null, lastError: "work failed" });
    expect(log.error).toHaveBeenCalledWith("outbox obx_1 not sent", expect.any(Error));
  });

  it("sends several rows in batches of the queue's size; a failed batch keeps each of its rows", async () => {
    const outbox = memoryOutbox({ now: Date.now() });
    const ids = ["a", "b", "c", "d", "e"];
    for (const id of ids) outbox.add(id);
    let calls = 0;
    const queue = queueDispatch(() => ++calls === 2, 2);
    await dispatchOutboxesUseCase([...ids, null], {
      outbox: outbox.repository,
      dispatch: queue.dispatch,
      log: quietLog,
    });
    expect(queue.sent.map((batch) => batch.map((message) => message.id))).toEqual([["a", "b"], ["e"]]);
    expect(ids.map((id) => outbox.rows.get(id)!.attempts)).toEqual([0, 0, 1, 1, 0]);
    expect(ids.map((id) => outbox.rows.get(id)!.dispatchedAt !== null)).toEqual([true, true, false, false, true]);
  });
});

describe("redelivering the outbox", () => {
  it("sends again the rows due, oldest first and at most the limit, and deletes rows done a week ago", async () => {
    const clock = { now: Date.parse("2026-12-29T00:00:00Z") };
    const outbox = memoryOutbox(clock);
    outbox.add("late", { availableAt: clock.now - 1000 });
    outbox.add("early", { availableAt: clock.now - 2000 });
    outbox.add("later", { availableAt: clock.now + 60_000 });
    outbox.add("sent", { dispatchedAt: clock.now });
    outbox.add("old", { processedAt: clock.now - outboxRetentionMs - 1 });
    outbox.add("recent", { processedAt: clock.now - outboxRetentionMs + 1 });
    const queue = queueDispatch(() => false);
    const ports = { outbox: outbox.repository, dispatch: queue.dispatch, log: quietLog };
    await redeliverOutboxUseCase({ now: new Date(clock.now), limit: 1 }, ports);
    expect(queue.sent.flat().map((message) => message.id)).toEqual(["early"]);
    await redeliverOutboxUseCase({ now: new Date(clock.now) }, ports);
    expect(queue.sent.flat().map((message) => message.id)).toEqual(["early", "late"]);
    expect(outbox.rows.has("old")).toBe(false);
    expect(outbox.rows.has("recent")).toBe(true);
  });

  it("waits longer after each failed attempt, at most a day", () => {
    expect([1, 2, 3, 20].map(outboxBackoffMs)).toEqual([60_000, 120_000, 240_000, 86_400_000]);
    expect(outboxBackoffMs(0)).toBe(60_000);
  });
});
