import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { apiHandlers, fixtures } from "@/shared/storybook";
import { CommentForm } from "./comment-form";

const meta = {
  title: "App/Features/CommentForm",
  component: CommentForm,
  args: { task: fixtures.task() },
  parameters: { msw: { handlers: apiHandlers } },
  decorators: [
    (Story) => (
      <div className="max-w-2xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CommentForm>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One line at the bottom of a task; the formatting buttons open while writing. */
export const Editor: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Send comment" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Attach image or video" })).toBeInTheDocument();
  },
};
