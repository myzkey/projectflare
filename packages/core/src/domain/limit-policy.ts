/**
 * How a write that a limit counts stays within it, whatever the database: refused before when the limit is already
 * used up, and counted again after, when concurrent writes could have passed together: then this one is undone and
 * refused, so the count never stays above the limit (at worst, both are refused).
 */
import type { ApplicationError } from "./errors";

export type LimitedWrite<T> = {
  /** The limit; undefined: none, the write is made without counting. */
  max: number | undefined;
  /** How much the write adds to the count (0: nothing new, only checked after). */
  adds: number;
  /** What the limit counts, now. */
  count(): Promise<number>;
  /** The error when it is used up. */
  refuse(max: number): ApplicationError;
  write(): Promise<T>;
  /** Takes back what `write` did. */
  undo(): Promise<void>;
};

export async function writeWithinLimit<T>(limited: LimitedWrite<T>): Promise<T> {
  const { max } = limited;
  if (max === undefined) return limited.write();
  if (limited.adds > 0 && (await limited.count()) + limited.adds > max) throw limited.refuse(max);
  const result = await limited.write();
  if ((await limited.count()) > max) {
    await limited.undo();
    throw limited.refuse(max);
  }
  return result;
}
