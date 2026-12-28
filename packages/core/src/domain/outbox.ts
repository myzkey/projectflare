/**
 * The outbox of task changes (docs/architecture.md, "Task Outbox"): when a row's work is tried again, how long a
 * worker holds it, and how long a done row is kept. Pure values only: the clock is the caller's.
 */

/** How long a worker holds a row it is working on before another may take it. */
export const outboxLeaseMs = 15 * 60 * 1000;

/** The wait before a row that could not be sent or handled is tried again: longer with each attempt, at most a day. */
export const outboxBackoffMs = (attempts: number) => Math.min(60_000 * 2 ** Math.max(attempts - 1, 0), 86_400_000);

/** A row done longer ago than this is deleted by the cron. */
export const outboxRetentionMs = 7 * 24 * 60 * 60 * 1000;

/** The most rows one cron pass sends again. */
export const outboxRedeliveryLimit = 100;
