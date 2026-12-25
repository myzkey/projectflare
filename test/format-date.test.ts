import { describe, expect, it } from "vitest";
import { formatLongDate, formatShortDate } from "../apps/web/src/shared/lib/format-date";

describe("date formats", () => {
  const now = new Date(2026, 11, 25);

  it("writes a short date with two-digit months and days, and the year when it is not this one", () => {
    expect(formatShortDate("2026-12-08", "ja", now)).toBe("12/08");
    expect(formatShortDate("2026-06-28 10:00:00", "ja", now)).toBe("06/28");
    expect(formatShortDate("2027-01-10", "en", now)).toBe("2027/01/10");
  });

  it("writes a long Japanese date with two digits too", () => {
    expect(formatLongDate("2026-12-08", "ja", now)).toBe("12/08（火）");
    expect(formatLongDate("2027-01-05", "ja", now)).toBe("2027/01/05（火）");
  });
});
