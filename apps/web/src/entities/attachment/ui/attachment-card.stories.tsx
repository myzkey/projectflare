import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { fixtures } from "@/shared/storybook";
import { AttachmentCard } from "./attachment-card";

const meta = {
  title: "App/Entities/AttachmentCard",
  component: AttachmentCard,
  args: { attachment: fixtures.attachment() },
  decorators: [
    (Story) => (
      <div className="max-w-xs">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AttachmentCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("pricing-mockup.svg")).toBeInTheDocument();
    await expect(canvas.getByText("48 KB")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Copy Markdown" })).not.toBeInTheDocument();
  },
};

/** On a task's media tab: copy the Markdown that embeds it, or insert it into the description being edited. */
export const WithActions: Story = {
  args: { copyable: true, insertTarget: "description" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Copy Markdown" })).toHaveAttribute(
      "title",
      fixtures.attachment().markdown,
    );
    await expect(canvas.getByRole("button", { name: "Insert" })).toBeInTheDocument();
  },
};
