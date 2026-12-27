import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { DueDate } from "./due-date";

const meta = {
  title: "App/Entities/DueDate",
  component: DueDate,
  args: { value: "2027-01-15", state: "normal" },
  argTypes: { state: { control: "inline-radio", options: ["overdue", "soon", "normal", "none"] } },
} satisfies Meta<typeof DueDate>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Normal: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/01\/15/)).toBeInTheDocument();
  },
};

export const Soon: Story = { args: { value: "2026-12-30", state: "soon" } };

export const Overdue: Story = { args: { value: "2026-12-01", state: "overdue" } };

/** No date: the table's placeholder dash. */
export const NoDate: Story = { args: { value: null, state: "none" } };
