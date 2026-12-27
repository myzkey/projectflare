import type { Meta, StoryObj } from "@storybook/react-vite";
import { CircleCheck, GitBranch } from "lucide-react";
import { Badge } from "./badge";

const meta = {
  title: "Data display/Badge",
  component: Badge,
  args: { children: "To do" },
  argTypes: {
    tone: { control: "inline-radio", options: ["neutral", "success", "brand", "danger"] },
    size: { control: "inline-radio", options: ["sm", "md"] },
  },
} satisfies Meta<typeof Badge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Neutral: Story = {};

export const Success: Story = { args: { tone: "success", children: "Done", icon: <CircleCheck /> } };

export const Brand: Story = { args: { tone: "brand", children: "New" } };

export const Danger: Story = { args: { tone: "danger", children: "Overdue" } };

/** Medium: as tall as a medium button, for headers and toolbars. */
export const Medium: Story = { args: { size: "md", children: "main", icon: <GitBranch /> } };

export const AllTones: Story = {
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Badge>To do</Badge>
      <Badge tone="success">Done</Badge>
      <Badge tone="brand">New</Badge>
      <Badge tone="danger">Overdue</Badge>
    </div>
  ),
};
