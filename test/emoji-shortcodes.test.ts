import { describe, expect, it } from "vitest";
import { findEmojiShortcodes, typedEmojiShortcode } from "../packages/core/src/domain/custom-emoji";

const names = (text: string) => findEmojiShortcodes(text).map((found) => found.name);

describe("emoji names in text", () => {
  it("finds :name: where it stands apart, with where it starts", () => {
    expect(findEmojiShortcodes("Ship it :ship-it: now")).toEqual([{ index: 8, text: ":ship-it:", name: "ship-it" }]);
    expect(names(":a::b_2: (:ok:)「:ok:」")).toEqual(["a", "b_2", "ok", "ok"]);
    expect(names(":party-parrot-dance-with-friends:")).toEqual(["party-parrot-dance-with-friends"]);
  });

  it("finds none in times, words, other cases or names too long", () => {
    expect(names("at 10:30:45, a:b:c, x:ok:y, :Ok:, ::, :-x:")).toEqual([]);
    expect(names(`:${"a".repeat(33)}:`)).toEqual([]);
  });

  it("reads a name being written up to the caret, from : and a letter", () => {
    expect(typedEmojiShortcode("Nice :Sh")).toEqual({ index: 5, query: "sh" });
    expect(typedEmojiShortcode(":ship-")).toEqual({ index: 0, query: "ship-" });
    for (const text of ["Note:", "Note: ", "10:3", "a:b", ":ship-it:", ": x"]) {
      expect(typedEmojiShortcode(text)).toBeNull();
    }
  });
});
