/** The person's calendar day (in their own time zone) as YYYY-MM-DD: what due dates are compared with. */
export function localDay(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * A YYYY-MM-DD calendar day as midnight UTC, to count whole days between calendar days: in UTC a day is always
 * 24 hours, so a daylight-saving change in the person's zone cannot shift one.
 */
export function dayValue(value: string): number {
  return Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
}
