import type { Meta, StoryObj } from "@storybook/react-vite";
import { CalendarDays, Columns3, List } from "lucide-react";
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";
import { SegmentedControl, SegmentedItem } from "./segmented-control";

const views = [
  { value: "list", label: "List", icon: <List /> },
  { value: "board", label: "Board", icon: <Columns3 /> },
  { value: "calendar", label: "Calendar", icon: <CalendarDays /> },
] as const;

function ViewSwitcher({ label, onSelect, icons }: { label: string; onSelect(value: string): void; icons: boolean }) {
  const [view, setView] = useState<string>("list");
  return (
    <SegmentedControl label={label}>
      {views.map((item) => (
        <SegmentedItem
          key={item.value}
          icon={icons ? item.icon : undefined}
          active={view === item.value}
          onClick={() => {
            setView(item.value);
            onSelect(item.value);
          }}
        >
          {item.label}
        </SegmentedItem>
      ))}
    </SegmentedControl>
  );
}

const meta = {
  title: "Forms/SegmentedControl",
  component: ViewSwitcher,
  args: { label: "View", onSelect: fn(), icons: true },
} satisfies Meta<typeof ViewSwitcher>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One item is pressed at a time; the group is named by its legend. */
export const WithIcons: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("group", { name: "View" })).toBeInTheDocument();
    const list = canvas.getByRole("button", { name: "List" });
    const board = canvas.getByRole("button", { name: "Board" });
    await expect(list).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(board);
    await expect(board).toHaveAttribute("aria-pressed", "true");
    await expect(list).toHaveAttribute("aria-pressed", "false");
    await expect(args.onSelect).toHaveBeenCalledWith("board");
  },
};

export const TextOnly: Story = { args: { icons: false } };
