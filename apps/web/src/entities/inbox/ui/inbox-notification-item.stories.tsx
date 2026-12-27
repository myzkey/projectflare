import type { Meta, StoryObj } from "@storybook/react-vite";
import { NotificationList } from "@projectflare/ui";
import { expect, fn, userEvent } from "storybook/test";
import { fixtures } from "@/shared/storybook";
import { InboxNotificationItem } from "./inbox-notification-item";

const meta = {
  title: "App/Entities/InboxNotificationItem",
  component: InboxNotificationItem,
  args: { notification: fixtures.notification(), onOpen: fn() },
  parameters: { width: "medium" },
  decorators: [
    // As the inbox page lists them.
    (Story) => (
      <NotificationList label="Notifications">
        <Story />
      </NotificationList>
    ),
  ],
} satisfies Meta<typeof InboxNotificationItem>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Who did what to which task, the start of the comment and when; pressing it opens the task. */
export const UnreadComment: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText("Noah Patel commented on WEB-214")).toBeInTheDocument();
    await expect(canvas.getByText(/Unread:/)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: /commented on WEB-214/ }));
    await expect(args.onOpen).toHaveBeenCalledOnce();
  },
};

export const ReadAssignment: Story = {
  args: {
    notification: fixtures.notification({ kind: "assigned", excerpt: null, read_at: "2026-12-27T10:00:00.000Z" }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Noah Patel assigned WEB-214 to you")).toBeInTheDocument();
    await expect(canvas.queryByText(/Unread:/)).not.toBeInTheDocument();
  },
};

/** An automation has no actor; a project without a key names the task by its title. */
export const ByAutomation: Story = {
  args: {
    notification: fixtures.notification({ kind: "mentioned", actor_user_id: null, actor_name: null, task_key: null }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("An automation mentioned you in Update the pricing table")).toBeInTheDocument();
  },
};
