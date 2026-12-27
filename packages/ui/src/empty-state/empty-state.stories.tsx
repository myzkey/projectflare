import type { Meta, StoryObj } from "@storybook/react-vite";
import { Inbox, Plus } from "lucide-react";
import { expect } from "storybook/test";
import { Button } from "../button/button";
import { EmptyState } from "./empty-state";

const meta = {
  title: "Feedback/EmptyState",
  component: EmptyState,
  args: { children: "Comments on this task will appear here." },
  argTypes: { size: { control: "inline-radio", options: ["compact", "regular"] } },
  decorators: [
    (Story) => (
      <div className="max-w-xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Without a title or icon: one compact line, for lists inside panels. */
export const Compact: Story = {};

export const WithIconAndAction: Story = {
  args: {
    title: "No invitations",
    icon: <Inbox />,
    children: "Invite a teammate by email; they join once they accept.",
    action: (
      <Button size="sm" variant="secondary" icon={<Plus />}>
        Invite
      </Button>
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No invitations")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Invite" })).toBeInTheDocument();
  },
};

/** The mascot, for a page that is empty as a whole. */
export const Mascot: Story = {
  args: { mascot: true, title: "No projects yet", children: "Create a project to start planning work with your team." },
};
