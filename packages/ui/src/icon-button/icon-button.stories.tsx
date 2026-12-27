import type { Meta, StoryObj } from "@storybook/react-vite";
import { Pencil, Settings, Trash2 } from "lucide-react";
import { expect, fn, userEvent } from "storybook/test";
import { IconButton } from "./icon-button";

const meta = {
  title: "Actions/IconButton",
  component: IconButton,
  args: { label: "Settings", icon: <Settings />, onClick: fn() },
  argTypes: {
    variant: { control: "inline-radio", options: ["primary", "secondary", "ghost", "danger"] },
    size: { control: "inline-radio", options: ["sm", "md"] },
  },
} satisfies Meta<typeof IconButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The label is the accessible name and the tooltip. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    const button = canvas.getByRole("button", { name: "Settings" });
    await expect(button).toHaveAttribute("title", "Settings");
    await userEvent.click(button);
    await expect(args.onClick).toHaveBeenCalledOnce();
  },
};

export const Ghost: Story = { args: { variant: "ghost", label: "Edit", icon: <Pencil /> } };

export const DangerSmall: Story = { args: { variant: "danger", size: "sm", label: "Delete", icon: <Trash2 /> } };

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Settings" }));
    await expect(args.onClick).not.toHaveBeenCalled();
  },
};
