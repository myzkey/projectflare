import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";
import { InlineSelect } from "./inline-select";

const meta = {
  title: "Forms/InlineSelect",
  component: InlineSelect,
  args: { label: "Group by", defaultValue: "status", onChange: fn() },
  render: (args) => (
    <InlineSelect {...args}>
      <option value="status">Status</option>
      <option value="assignee">Assignee</option>
      <option value="milestone">Milestone</option>
    </InlineSelect>
  ),
} satisfies Meta<typeof InlineSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas }) => {
    const select = canvas.getByRole("combobox", { name: "Group by" });
    await userEvent.selectOptions(select, "milestone");
    await expect(select).toHaveValue("milestone");
    await expect(args.onChange).toHaveBeenCalledOnce();
  },
};

export const Disabled: Story = { args: { disabled: true } };
