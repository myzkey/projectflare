import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus, Trash2 } from "lucide-react";
import { expect, fn, userEvent } from "storybook/test";
import { Button } from "./button";

const meta = {
  title: "Actions/Button",
  component: Button,
  args: { children: "Create task", onClick: fn() },
  argTypes: {
    variant: { control: "inline-radio", options: ["primary", "secondary", "ghost", "danger"] },
    size: { control: "inline-radio", options: ["sm", "md"] },
  },
} satisfies Meta<typeof Button>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Primary: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Create task" }));
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
};

export const Secondary: Story = { args: { variant: "secondary", children: "Cancel" } };

export const Ghost: Story = { args: { variant: "ghost", children: "Show archived" } };

export const Danger: Story = { args: { variant: "danger", children: "Delete project", icon: <Trash2 /> } };

export const SmallWithIcon: Story = { args: { size: "sm", icon: <Plus />, children: "Add" } };

export const Disabled: Story = {
  args: { disabled: true, children: "Saving…" },
  play: async ({ args, canvas }) => {
    const button = canvas.getByRole("button", { name: "Saving…" });
    await expect(button).toBeDisabled();
    await userEvent.click(button);
    await expect(args.onClick).not.toHaveBeenCalled();
  },
};

export const SubmitType: Story = {
  args: { type: "submit", children: "Save" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Save" })).toHaveAttribute("type", "submit");
  },
};

/** A long label is cut with an ellipsis instead of widening its container. */
export const LongLabel: Story = {
  args: { variant: "secondary", children: "Move every open task in this milestone to the next milestone" },
  decorators: [
    (Story) => (
      <div className="w-56">
        <Story />
      </div>
    ),
  ],
};
