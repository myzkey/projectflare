import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { CommentBody } from "./comment-body";

const meta = {
  title: "App/Entities/CommentBody",
  component: CommentBody,
  args: { body: "Looks good to me. I moved the **legacy plan** to the bottom of the table." },
  decorators: [
    (Story) => (
      <div className="max-w-xl">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof CommentBody>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Short: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "Read more" })).not.toBeInTheDocument();
  },
};

/** Over 280 characters it is folded, with a button to read the rest and to fold it again. */
export const Long: Story = {
  args: {
    body: [
      "I went through the pricing page with the finance team. Three things before we ship:",
      "",
      "1. The legacy plan still shows the old prices; hide it for new visitors but keep it for existing customers.",
      "2. The annual toggle should default to monthly in the EU, where the law asks for the monthly price first.",
      "3. The FAQ links to the old refund policy. **Legal** sent the new text yesterday; it is in the shared drive.",
    ].join("\n"),
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/shared drive/)).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Read more" }));
    await expect(canvas.getByText(/shared drive/)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Show less" }));
    await expect(canvas.queryByText(/shared drive/)).not.toBeInTheDocument();
  },
};
