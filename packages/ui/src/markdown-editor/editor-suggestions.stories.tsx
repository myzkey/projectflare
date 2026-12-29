import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, screen, userEvent, waitFor } from "storybook/test";
import { Avatar } from "../avatar/avatar";
import type { EditorSuggestionSource } from "./editor-suggestions";
import { LazyMarkdownEditor } from "./lazy-markdown-editor";

const tasks = [
  { number: 12, title: "Design the sign-in page", status: "In Progress" },
  { number: 11, title: "Write the release notes", status: "Todo" },
  { number: 7, title: "Fix the login redirect", status: "Done" },
];
const people = [
  { id: "mia", name: "Mia Chen", email: "mia@example.com" },
  { id: "sato", name: "佐藤 美咲", email: "sato@example.com" },
];

/** A source the way an app gives one: a query after a character at a word's start, items filtered by it. */
function useDemoSource(
  trigger: string,
  label: string,
  emptyLabel: string,
  itemsFor: (query: string) => EditorSuggestionSource["items"],
): EditorSuggestionSource {
  const [query, setQuery] = useState<string | null>(null);
  return {
    label,
    emptyLabel,
    items: query === null ? [] : itemsFor(query.toLowerCase()),
    match: (text) => {
      const at = text.lastIndexOf(trigger);
      if (at === -1 || (at > 0 && !/\s/.test(text[at - 1] ?? ""))) return null;
      const typed = text.slice(at + 1);
      return /\s/.test(typed) ? null : { start: at, query: typed };
    },
    onQueryChange: setQuery,
  };
}

/** A comment box offering tasks after # and people after @, as the app's comment box does. */
function SuggestionsDemo() {
  const taskSource = useDemoSource("#", "Tasks", "No matching tasks", (query) =>
    tasks
      .filter((task) => String(task.number).startsWith(query) || task.title.toLowerCase().includes(query))
      .map((task) => ({
        id: String(task.number),
        hint: `PF-${task.number}`,
        label: task.title,
        detail: task.status,
        text: `#${task.number} `,
      })),
  );
  const peopleSource = useDemoSource("@", "People", "No matching people", (query) =>
    people
      .filter((person) => person.name.toLowerCase().includes(query) || person.email.startsWith(query))
      .map((person) => ({
        id: person.id,
        label: person.name,
        detail: person.email,
        leading: <Avatar name={person.name} size="sm" />,
        text: `@${person.name} `,
      })),
  );
  return (
    <form className="max-w-xl">
      <LazyMarkdownEditor
        name="body"
        placeholder="Write a comment"
        ariaLabel="Write a comment"
        size="md"
        suggestions={[taskSource, peopleSource]}
      />
    </form>
  );
}

const meta = {
  title: "Forms/MarkdownEditor/Suggestions",
  component: SuggestionsDemo,
} satisfies Meta<typeof SuggestionsDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

const hiddenValue = (canvasElement: HTMLElement) =>
  (canvasElement.querySelector('input[name="body"]') as HTMLInputElement).value;

/** Type # and a number or words: ↑ ↓ move, Enter or Tab choose, Escape closes; @ offers people. */
export const TasksAndPeople: Story = {
  play: async ({ canvas, canvasElement }) => {
    const editor = await canvas.findByRole("textbox", { name: "Write a comment" });
    await userEvent.click(editor);
    await userEvent.keyboard("See #");
    const list = await screen.findByRole("listbox", { name: "Tasks" });
    await expect(list).toBeVisible();
    await userEvent.keyboard("log");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1));
    await expect(screen.getByRole("option", { name: /Fix the login redirect/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(hiddenValue(canvasElement)).toBe("See #7 "));

    await userEvent.keyboard("@");
    await screen.findByRole("listbox", { name: "People" });
    await userEvent.keyboard("{ArrowDown}{Tab}");
    await waitFor(() => expect(hiddenValue(canvasElement)).toBe("See #7 @佐藤 美咲 "));

    await userEvent.keyboard("#zzz");
    await expect(await screen.findByText("No matching tasks")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await expect(hiddenValue(canvasElement)).toBe("See #7 @佐藤 美咲 #zzz");
  },
};
