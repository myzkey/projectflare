/**
 * Where business time comes from: every timestamp the domain records (created_at, updated_at, completed_at, run and
 * event times) is read from the clock by the use case and handed to the repository, never taken from the database
 * (column defaults, CURRENT_TIMESTAMP) or the adapter's own wall clock. The composition root wires the real one;
 * tests give a fixed one.
 */
export type Clock = {
  /** The current instant, ISO 8601 in UTC (2026-01-02T03:04:05.678Z). */
  now(): string;
};
