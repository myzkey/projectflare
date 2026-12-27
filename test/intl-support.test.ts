import { describe, expect, it, vi } from "vitest";
import { ensureIntlSupport } from "@/shared/i18n/intl-support";
import { selectableLocales } from "@/shared/i18n/locales";

describe("browser locale compatibility", () => {
  it("keeps native Intl when the language is supported", async () => {
    const native = Intl.DateTimeFormat;
    await ensureIntlSupport("en");
    expect(Intl.DateTimeFormat).toBe(native);
  });

  it("restores Basque dates and relative time without losing the other languages or time zones", async () => {
    const originals = {
      DateTimeFormat: Object.getOwnPropertyDescriptor(Intl, "DateTimeFormat")!,
      RelativeTimeFormat: Object.getOwnPropertyDescriptor(Intl, "RelativeTimeFormat")!,
      PluralRules: Object.getOwnPropertyDescriptor(Intl, "PluralRules")!,
    };
    const dateMethods = Object.fromEntries(
      ["toLocaleString", "toLocaleDateString", "toLocaleTimeString"].map((name) => [
        name,
        Object.getOwnPropertyDescriptor(Date.prototype, name)!,
      ]),
    );
    const nativeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
    const support = vi.spyOn(Intl.DateTimeFormat, "supportedLocalesOf").mockReturnValue([]);
    try {
      await ensureIntlSupport("eu");
      expect(new Intl.DateTimeFormat("eu", { month: "long", timeZone: "UTC" }).format(new Date("2026-12-27"))).toBe(
        "abendua",
      );
      expect(new Intl.RelativeTimeFormat("eu").format(-5, "day")).toBe("duela 5 egun");
      for (const locale of selectableLocales) {
        expect(Intl.DateTimeFormat.supportedLocalesOf(locale), locale).toHaveLength(1);
        expect(Intl.RelativeTimeFormat.supportedLocalesOf(locale), locale).toHaveLength(1);
        expect(Intl.PluralRules.supportedLocalesOf(locale), locale).toHaveLength(1);
      }
      expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(nativeZone);
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Tokyo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        calendar: "gregory",
      }).formatToParts(new Date("2026-12-27T23:00:00Z"));
      expect(parts.find((part) => part.type === "day")?.value).toBe("28");
    } finally {
      support.mockRestore();
      Object.defineProperties(Intl, originals);
      Object.defineProperties(Date.prototype, dateMethods);
    }
  });
});
