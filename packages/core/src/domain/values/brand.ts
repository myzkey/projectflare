import { ApplicationError } from "../errors";

declare const brand: unique symbol;

/**
 * A value that went through its parse function. The brands it carries are its keys, so a more specific value is also
 * the more general one: a Name (`"Text" | "Name"`) is a Text, but a plain string is neither and does not compile where
 * one is expected. Brands exist only for the compiler; at run time the value is the string or number itself.
 */
export type Brand<T, B extends string> = T & { readonly [brand]: { readonly [K in B]: true } };

/** What every parse function is told: the request field it reads (sent back in the error) and, optionally, codes. */
export type FieldOptions = { field: string };

/** 400 with the field: the caller's mistake, never a 500. */
export function invalid(code: string, field: string): never {
  throw new ApplicationError(code, 400, { field });
}

/**
 * A value read back from the database, kept unchanged by an update (a name that is not renamed, a date that is not
 * moved). It was checked when it was written, or was written before a rule existed and is kept as it is rather than
 * blocking every other change. Never for anything a request sends.
 */
export function storedValue<T extends Brand<string | number, string>>(value: string | number): T;
export function storedValue<T extends Brand<string | number, string>>(value: string | number | null): T | null;
export function storedValue<T extends Brand<string | number, string>>(value: string | number | null): T | null {
  return value as T | null;
}
