import { describe, expect, it } from "vitest";
import { formatDate, formatLongDate, formatShortDate } from "../apps/web/src/shared/lib/format-date";

describe("date formats", () => {
  const now = new Date(2026, 11, 25);

  it("writes a short date with two-digit months and days, and the year when it is not this one", () => {
    expect(formatShortDate("2026-12-08", "ja", now)).toBe("12/08");
    expect(formatShortDate("2026-06-28 10:00:00", "ja", now)).toBe("06/28");
    expect(formatShortDate("2027-01-10", "en", now)).toBe("01/10/2027");
  });

  it("keeps absent or invalid dates safe to display", () => {
    expect(formatShortDate("", "fr", now)).toBe("");
    expect(formatShortDate("not-a-date", "fr", now)).toBe("not-a-date");
    expect(formatShortDate("2026-02-30", "fr", now)).toBe("2026-02-30");
  });

  it("uses the reader's date order for ambiguous calendar days", () => {
    expect(formatShortDate("2026-12-03", "en", now)).toBe("12/03");
    expect(formatShortDate("2026-12-03", "fr", now)).toBe("03/12");
    expect(formatShortDate("2026-12-03", "de", now)).toBe("03.12.");
    expect(formatShortDate("2026-12-03", "pseudo", now)).toBe("12/03");
  });

  it("localizes complete timestamps beyond Japanese and English", () => {
    const value = "2026-12-03T12:00:00Z";
    expect(formatDate(value, "fr")).toBe(
      new Intl.DateTimeFormat("fr", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(value)),
    );
  });

  it.each(["fa", "th"] as const)("keeps calendar days Gregorian in %s", (locale) => {
    const date = new Date(2027, 0, 5);
    expect(formatLongDate("2027-01-05", locale, now)).toBe(
      new Intl.DateTimeFormat(locale, {
        calendar: "gregory",
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(date),
    );
  });

  it("writes a long Japanese date with two digits too", () => {
    expect(formatLongDate("2026-12-08", "ja", now)).toBe("12/08（火）");
    expect(formatLongDate("2027-01-05", "ja", now)).toBe("2027/01/05（火）");
  });
});
