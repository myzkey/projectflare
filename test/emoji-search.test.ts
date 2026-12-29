import { describe, expect, it } from "vitest";
import {
  loadEmojiCatalog,
  normalizeEmojiQuery,
  searchEmojiCatalog,
} from "../apps/web/src/features/react-to-comment/model/emoji-search";

// The picker's search over the emoji dataset: by English and Japanese names and tags, however the kana is typed.

const catalog = await loadEmojiCatalog(true);
const found = (query: string) => searchEmojiCatalog(catalog, query).map((emoji) => emoji.emoji);

describe("emoji search", () => {
  it("folds case, width and katakana", () => {
    expect(normalizeEmojiQuery(" ＲＯＣＫＥＴ ")).toBe("rocket");
    expect(normalizeEmojiQuery("ロケット")).toBe("ろけっと");
  });

  it("finds an emoji by its English or Japanese name, best match first", () => {
    for (const query of ["rocket", "ロケット", "ろけっと", "Rocke"]) expect(found(query)[0], query).toBe("🚀");
    // A name that is the query comes before one that only starts with it.
    expect(found("rock").slice(0, 2)).toEqual(["🪨", "🚀"]);
    expect(found("寿司")).toContain("🍣");
    expect(found("cat face")).toContain("🐱");
  });

  it("sends a quick reaction's emoji by its name, and leaves out what is no reaction", () => {
    const thumbs = searchEmojiCatalog(catalog, "thumbs up")[0];
    expect(thumbs).toMatchObject({ emoji: "👍", content: "+1" });
    // Skin tone swatches and lone regional indicators are parts of other emoji.
    expect(catalog.some((emoji) => emoji.emoji === "🏽" || emoji.emoji === "🇦")).toBe(false);
    expect(catalog.length).toBeGreaterThan(1500);
  });

  it("names it in Japanese for a Japanese viewer, in English otherwise", async () => {
    expect(searchEmojiCatalog(catalog, "rocket")[0]?.label).toBe("ロケット");
    expect(searchEmojiCatalog(await loadEmojiCatalog(false), "rocket")[0]?.label).toBe("rocket");
  });

  it("finds nothing for nothing", () => {
    expect(found("   ")).toEqual([]);
    expect(found("zzzzqqq")).toEqual([]);
    expect(searchEmojiCatalog(catalog, "face", 5)).toHaveLength(5);
  });
});
