import { vi } from "vitest";
import worker from "../../packages/cloudflare/src";
import type { Env } from "../../packages/cloudflare/src/infrastructure/cloudflare/env";

/**
 * A Cloudflare Queue for tests: it keeps what is sent, or refuses it while `failing` is set (as a queue that is
 * down), so a test checks what a sender does when the send fails. Use it as the env's queue binding:
 *   const queue = createTestQueue(); env = { ...env, PROJECTFLARE_QUEUE: queue.binding };
 */
export function createTestQueue() {
  const state = {
    /** The bodies sent, in order; `splice(0)` takes them. */
    sent: [] as any[],
    /** While true, every send throws, as when the queue is unavailable. */
    failing: false,
    /** How many sends were refused. */
    refused: 0,
  };
  const accept = (bodies: unknown[]) => {
    if (state.failing) {
      state.refused += 1;
      throw new Error("queue unavailable");
    }
    state.sent.push(...bodies);
  };
  const binding = {
    send: async (body: unknown) => accept([body]),
    sendBatch: async (messages: { body: unknown }[]) => accept(messages.map((message) => message.body)),
  };
  return Object.assign(state, { binding: binding as never as Queue });
}

export type TestQueue = ReturnType<typeof createTestQueue>;

/** A delivered message that records its `ack` and `retry` (with their options), as the consumer gets one. */
export function queueMessage(id: string, body: unknown, attempts = 1) {
  return { id, body, attempts, timestamp: new Date(), ack: vi.fn(), retry: vi.fn() };
}

export type TestQueueMessage = ReturnType<typeof queueMessage>;

/**
 * Hands messages to the Worker's queue consumer as one batch, as the queue would, and gives them back to check
 * which were acked and which retried. Bodies are made into messages (`m0`, `m1`, ...); messages are passed as they are.
 */
export async function deliverQueue(
  env: Env,
  messages: readonly (TestQueueMessage | { body: unknown })[] | readonly unknown[],
  queue = "projectflare-events",
): Promise<TestQueueMessage[]> {
  const batch = messages.map((item, index) => (isMessage(item) ? item : queueMessage(`m${index}`, item)));
  await worker.queue!({ queue, messages: batch, ackAll: vi.fn(), retryAll: vi.fn() } as never, env);
  return batch;
}

function isMessage(item: unknown): item is TestQueueMessage {
  return typeof item === "object" && item !== null && "ack" in item && "retry" in item && "id" in item;
}

/** Whether every message was acked once and none retried. */
export const allAcked = (messages: readonly TestQueueMessage[]) =>
  messages.every((message) => message.ack.mock.calls.length === 1 && message.retry.mock.calls.length === 0);
