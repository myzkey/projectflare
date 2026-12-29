// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReactionBar, type ReactionChoice } from "../packages/ui/src";

// The picker's search: typing shows what it found in place of the quick set, Down goes from the box to the first
// emoji, giving one closes the picker, and closing clears the search.

const choices: ReactionChoice[] = [
  { key: "+1", emoji: "👍", label: "Thumbs up" },
  { key: "rocket", emoji: "🚀", label: "Rocket" },
];
const catalog: ReactionChoice[] = [
  { key: "🐱", emoji: "🐱", label: "Cat face" },
  { key: "🐈", emoji: "🐈", label: "Cat" },
];

function Picker({ onToggle }: { onToggle(key: string, give: boolean): void }) {
  const [query, setQuery] = useState("");
  const results = catalog.filter((choice) => choice.label.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <ReactionBar
      label="Reactions"
      reactions={[]}
      choices={choices}
      addLabel="Add reaction"
      onToggle={onToggle}
      search={{
        label: "Search emoji",
        query,
        onQueryChange: setQuery,
        results,
        status: results.length ? undefined : "No emoji found",
      }}
    />
  );
}

afterEach(cleanup);

describe("ReactionBar search", () => {
  it("finds, moves by keys, gives and clears", () => {
    const onToggle = vi.fn();
    render(<Picker onToggle={onToggle} />);
    fireEvent.click(screen.getByRole("button", { name: "Add reaction" }));
    const box = screen.getByRole("searchbox", { name: "Search emoji" });
    expect(document.activeElement).toBe(box);
    expect(screen.getByRole("button", { name: "Rocket" })).toBeTruthy();

    fireEvent.change(box, { target: { value: "cat" } });
    expect(screen.queryByRole("button", { name: "Rocket" })).toBeNull();
    // Left and Right stay with the caret in the box.
    fireEvent.keyDown(box, { key: "ArrowRight" });
    expect(document.activeElement).toBe(box);
    fireEvent.keyDown(box, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cat face" }));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cat" }));
    fireEvent.click(screen.getByRole("button", { name: "Cat" }));
    expect(onToggle).toHaveBeenCalledWith("🐈", true);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Add reaction" }));
    const again = screen.getByRole("searchbox", { name: "Search emoji" }) as HTMLInputElement;
    expect(again.value).toBe("");
    fireEvent.change(again, { target: { value: "zzz" } });
    expect(screen.getByRole("status").textContent).toBe("No emoji found");
    fireEvent.keyDown(again, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
