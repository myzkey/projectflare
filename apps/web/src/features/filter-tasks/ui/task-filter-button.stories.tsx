import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import type { TaskFilter } from "@/entities/task";
import { fixtures } from "@/shared/storybook";
import { TaskFilterButton } from "./task-filter-button";

type DemoProps = { onFilterChange(filter: TaskFilter): void; onAssigneeChange(assignee: string): void };

/** The chip with its state held as the task list holds it (in the URL there). */
function FilterDemo({ onFilterChange, onAssigneeChange }: DemoProps) {
  const [filter, setFilter] = useState<TaskFilter>("open");
  const [assignee, setAssignee] = useState("all");
  const [milestone, setMilestone] = useState("all");
  const [category, setCategory] = useState("all");
  return (
    <TaskFilterButton
      filter={filter}
      defaultFilter="open"
      counts={{ all: 4, open: 3, review: 0, dueSoon: 1, overdue: 1, done: 1 }}
      onFilterChange={(next) => {
        setFilter(next);
        onFilterChange(next);
      }}
      tasks={fixtures.tasks}
      assignee={assignee}
      onAssigneeChange={(next) => {
        setAssignee(next);
        onAssigneeChange(next);
      }}
      milestone={milestone}
      onMilestoneChange={setMilestone}
      category={category}
      onCategoryChange={setCategory}
      resultCount={3}
    />
  );
}

const meta = {
  title: "App/Features/TaskFilterButton",
  component: FilterDemo,
  args: { onFilterChange: fn(), onAssigneeChange: fn() },
} satisfies Meta<typeof FilterDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The chip counts the filters that are on; choices apply at once and "Reset" turns them all off. */
export const ChooseAndReset: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    const dialog = await screen.findByRole("dialog", { name: "Filter" });
    await expect(dialog).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Assignee" }), "user-noah");
    await expect(args.onAssigneeChange).toHaveBeenLastCalledWith("user-noah");
    await expect(canvas.getByRole("button", { name: "Filter (1)" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Reset" }));
    await expect(args.onAssigneeChange).toHaveBeenLastCalledWith("all");
    await expect(args.onFilterChange).toHaveBeenLastCalledWith("open");
    await userEvent.click(screen.getByRole("button", { name: "Show 3 tasks" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await expect(canvas.getByRole("button", { name: "Filter" })).toBeInTheDocument();
  },
};
