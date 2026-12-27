import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";
import { Button } from "../button/button";
import { Toast, ToastRegion } from "./toast";

const meta = {
  title: "Feedback/Toast",
  component: Toast,
  args: { children: "Task moved to Done." },
  argTypes: { tone: { control: "inline-radio", options: ["success", "error", "warning"] } },
} satisfies Meta<typeof Toast>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Success: Story = {};

/** With live, it is announced politely to screen readers. */
export const ErrorLive: Story = {
  args: { tone: "error", live: true, children: "Could not save: you are offline." },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("Could not save: you are offline.");
  },
};

export const WithAction: Story = {
  args: { action: { label: "Undo", onClick: fn() }, children: "3 tasks archived." },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await expect(args.action?.onClick).toHaveBeenCalledOnce();
  },
};

export const WarningWithActions: Story = {
  args: {
    tone: "warning",
    children: "A new version of ProjectFlare is available.",
    actions: (
      <>
        <Button size="sm" variant="secondary">
          Later
        </Button>
        <Button size="sm">Reload</Button>
      </>
    ),
  },
};

export const LongMessage: Story = {
  args: {
    tone: "error",
    children:
      "The import stopped at row 214: the column “Due date” holds “next Friday”, which is not a date. Fix the row and import the file again.",
  },
};

/** Floating at the bottom of the screen, as for messages about the whole app. */
export const Floating: Story = {
  args: { floating: true, live: true, children: "Link copied." },
  render: (args) => (
    <ToastRegion>
      <Toast {...args} />
    </ToastRegion>
  ),
};
