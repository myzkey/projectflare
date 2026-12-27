import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";
import { type FilterTabItem, FilterTabs } from "./filter-tabs";

const items: FilterTabItem<string>[] = [
  { value: "open", label: "Open", count: 24 },
  { value: "overdue", label: "Overdue", count: 3, alert: true, description: "Past their due date and not done" },
  { value: "done", label: "Done", count: 118 },
  { value: "all", label: "All", count: 145 },
];

function TaskFilters({ onChange, items: shown }: { onChange(value: string): void; items: FilterTabItem<string>[] }) {
  const [value, setValue] = useState("open");
  return (
    <FilterTabs
      label="Task filter"
      value={value}
      items={shown}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

const meta = {
  title: "Navigation/FilterTabs",
  component: TaskFilters,
  args: { onChange: fn(), items },
} satisfies Meta<typeof TaskFilters>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("tablist", { name: "Task filter" })).toBeInTheDocument();
    await expect(canvas.getByRole("tab", { name: /^Open/ })).toHaveAttribute("aria-selected", "true");
    const overdue = canvas.getByRole("tab", { name: /^Overdue/ });
    await expect(overdue).toHaveAttribute("title", "Past their due date and not done");
    await userEvent.click(overdue);
    await expect(args.onChange).toHaveBeenCalledWith("overdue");
    await expect(overdue).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByRole("tab", { name: /^Open/ })).toHaveAttribute("aria-selected", "false");
  },
};

/** More tabs than fit: the row scrolls sideways. */
export const ManyTabs: Story = {
  args: {
    items: [
      ...items,
      { value: "mine", label: "Assigned to me", count: 7 },
      { value: "created", label: "Created by me", count: 41 },
      { value: "mentioned", label: "Mentioned", count: 2 },
      { value: "watching", label: "Watching", count: 0 },
    ],
  },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
};
