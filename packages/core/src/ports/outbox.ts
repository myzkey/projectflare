import type { TaskEvent } from "../domain/task-history";
import type { OutboxQueueMessage } from "./queue";

/** The work a `task.changed` row holds: the saved change's events, in the order they were recorded. */
export type TaskChangedWork = { type: "task.changed"; projectId: string; taskId: string; events: TaskEvent[] };

/**
 * A row of the outbox. `work` is null for a type this version does no work for (the row is only marked done), and
 * "unreadable" when its payload cannot be read (the attempt fails, and the row is tried again).
 */
export type OutboxEntry = {
  id: string;
  attempts: number;
  processedAt: string | null;
  work: TaskChangedWork | null | "unreadable";
};

/** Where the outbox's rows are kept. A `now` left out is the time of the call. */
export type OutboxRepository = {
  find(id: string): Promise<OutboxEntry | null>;
  /** Sent to the queue (a row already marked sent keeps its time). */
  markDispatched(id: string, now?: Date): Promise<void>;
  /** The same for several rows sent together, with one write. */
  markAllDispatched(ids: string[], now?: Date): Promise<void>;
  /**
   * Could not be sent or handled: not sent, `attempts` counted, `last_error` kept, and due again after
   * `outboxBackoffMs(attempts)`. A row already done is left alone.
   */
  markAttemptFailed(id: string, error: string, now?: Date): Promise<void>;
  /** Takes the row for `outboxLeaseMs` to do its work: false when it is done, or another worker holds it. */
  claim(id: string, now?: Date): Promise<boolean>;
  /** Its work is done (and it counts as sent). */
  finish(id: string, now?: Date): Promise<void>;
  /** Gives the row back after its work failed, for the next attempt. */
  release(id: string, error: string): Promise<void>;
  /** Rows to send again, oldest due first: never sent, or failed, and due at `now`. */
  listDue(now: Date, limit: number): Promise<string[]>;
  deleteProcessedBefore(before: Date): Promise<void>;
};

/**
 * Where a row's work goes: to a queue (which retries a message whose work failed), or done here. `process` throws
 * when the work failed (the row was given back).
 */
export type OutboxDispatch =
  | {
      kind: "queue";
      /** The most messages one batch takes. */
      batchSize: number;
      send(message: OutboxQueueMessage): Promise<void>;
      sendBatch(messages: OutboxQueueMessage[]): Promise<void>;
    }
  | { kind: "inline"; process(id: string): Promise<void> };

export type OutboxDispatchPorts = {
  outbox: OutboxRepository;
  dispatch: OutboxDispatch;
  log: { error(...values: unknown[]): void };
};
