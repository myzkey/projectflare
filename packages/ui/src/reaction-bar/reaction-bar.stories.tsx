import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";
import { type Reaction, ReactionBar, type ReactionChoice } from "./reaction-bar";

const choices: ReactionChoice[] = [
  { key: "+1", emoji: "👍", label: "Thumbs up" },
  { key: "-1", emoji: "👎", label: "Thumbs down" },
  { key: "laugh", emoji: "😄", label: "Laugh" },
  { key: "hooray", emoji: "🎉", label: "Hooray" },
  { key: "confused", emoji: "😕", label: "Confused" },
  { key: "heart", emoji: "❤️", label: "Heart" },
  { key: "rocket", emoji: "🚀", label: "Rocket" },
  { key: "eyes", emoji: "👀", label: "Eyes" },
];

/** A few emoji beyond the set, as a search over a catalog finds them. */
const catalog: ReactionChoice[] = [
  { key: "🐱", emoji: "🐱", label: "Cat face" },
  { key: "🐈", emoji: "🐈", label: "Cat" },
  { key: "🍣", emoji: "🍣", label: "Sushi" },
];

const given: Reaction[] = [
  { key: "+1", emoji: "👍", count: 2, mine: true, label: "You and Eve reacted with 👍" },
  { key: "heart", emoji: "❤️", count: 1, mine: false, label: "Bo reacted with ❤️" },
];

/** As a comment holds it: a toggle answers with the new reactions. */
function Reactions({
  onToggle,
  readOnly,
  searchable = false,
}: {
  onToggle(key: string, give: boolean): void;
  readOnly: boolean;
  searchable?: boolean;
}) {
  const [reactions, setReactions] = useState(given);
  const [query, setQuery] = useState("");
  const results = catalog.filter((choice) => choice.label.toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (key: string, give: boolean) => {
    onToggle(key, give);
    setReactions((current) => {
      const found = current.find((reaction) => reaction.key === key);
      const choice = [...choices, ...catalog].find((each) => each.key === key);
      if (!give) {
        return current.flatMap((reaction) =>
          reaction.key !== key
            ? [reaction]
            : reaction.count > 1
              ? [{ ...reaction, count: reaction.count - 1, mine: false }]
              : [],
        );
      }
      if (found)
        return current.map((reaction) =>
          reaction.key === key ? { ...reaction, count: reaction.count + 1, mine: true } : reaction,
        );
      return [
        ...current,
        { key, emoji: choice?.emoji ?? "", count: 1, mine: true, label: `You reacted with ${choice?.emoji}` },
      ];
    });
  };
  return (
    <ReactionBar
      label="Reactions"
      reactions={reactions}
      choices={readOnly ? undefined : choices}
      addLabel="Add reaction"
      onToggle={readOnly ? undefined : toggle}
      search={
        searchable
          ? {
              label: "Search emoji",
              query,
              onQueryChange: setQuery,
              results,
              status: results.length ? undefined : "No emoji found",
            }
          : undefined
      }
    />
  );
}

const meta = {
  title: "Actions/ReactionBar",
  component: Reactions,
  args: { onToggle: fn(), readOnly: false },
} satisfies Meta<typeof Reactions>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A pressed pill is one's own; pressing it takes it back. The picker gives one of the set. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    const mine = canvas.getByRole("button", { name: "You and Eve reacted with 👍 (2)" });
    await expect(mine).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(mine);
    await expect(args.onToggle).toHaveBeenCalledWith("+1", false);

    await userEvent.click(canvas.getByRole("button", { name: "Add reaction" }));
    const picker = canvas.getByRole("toolbar", { name: "Add reaction" });
    await expect(picker).toBeVisible();
    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByRole("button", { name: "Thumbs down" })).toHaveFocus();
    await userEvent.click(canvas.getByRole("button", { name: "Rocket" }));
    await expect(args.onToggle).toHaveBeenCalledWith("rocket", true);
    await expect(canvas.queryByRole("toolbar")).toBeNull();
    await expect(canvas.getByRole("button", { name: "Add reaction" })).toHaveFocus();

    await userEvent.click(canvas.getByRole("button", { name: "Add reaction" }));
    await userEvent.keyboard("{Escape}");
    await expect(canvas.queryByRole("toolbar")).toBeNull();
  },
};

/** Someone who may not react sees the reactions, with no way to change them. */
export const ReadOnly: Story = {
  args: { readOnly: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByTitle("Bo reacted with ❤️")).toBeVisible();
    await expect(canvas.getByText("Bo reacted with ❤️ (1)")).toHaveClass("sr-only");
    await expect(canvas.queryByRole("button")).toBeNull();
  },
};

/** With a search: typing finds emoji beyond the set, Down goes to the first, and closing clears the search. */
export const WithSearch: Story = {
  args: { searchable: true },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add reaction" }));
    const box = canvas.getByRole("searchbox", { name: "Search emoji" });
    await expect(box).toHaveFocus();
    await expect(canvas.getByRole("button", { name: "Rocket" })).toBeVisible();

    await userEvent.type(box, "cat");
    await expect(canvas.queryByRole("button", { name: "Rocket" })).toBeNull();
    await userEvent.keyboard("{ArrowDown}");
    await expect(canvas.getByRole("button", { name: "Cat face" })).toHaveFocus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByRole("button", { name: "Cat" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await expect(args.onToggle).toHaveBeenCalledWith("🐈", true);
    await expect(canvas.queryByRole("dialog")).toBeNull();

    await userEvent.click(canvas.getByRole("button", { name: "Add reaction" }));
    await expect(canvas.getByRole("searchbox", { name: "Search emoji" })).toHaveValue("");
    await userEvent.type(canvas.getByRole("searchbox", { name: "Search emoji" }), "zzz");
    await expect(canvas.getByRole("status")).toHaveTextContent("No emoji found");
    await userEvent.keyboard("{Escape}");
    await expect(canvas.queryByRole("dialog")).toBeNull();
  },
};
