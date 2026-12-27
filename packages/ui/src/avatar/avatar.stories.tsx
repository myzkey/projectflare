import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { Avatar } from "./avatar";

const meta = {
  title: "Data display/Avatar",
  component: Avatar,
  args: { name: "Mia Chen" },
  argTypes: { size: { control: "inline-radio", options: ["sm", "md", "lg"] } },
} satisfies Meta<typeof Avatar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Latin names show two initials. */
export const Latin: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("MC")).toBeInTheDocument();
  },
};

/** Other scripts show the first character. */
export const Japanese: Story = {
  args: { name: "山田 太郎", size: "lg" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("山")).toBeInTheDocument();
  },
};

export const Sizes: Story = {
  render: () => (
    <div className="flex items-center gap-3">
      <Avatar name="Ava Brooks" size="sm" />
      <Avatar name="Noah Patel" />
      <Avatar name="Lena Fischer" size="lg" />
    </div>
  ),
};

/** The colour follows the name, so a person keeps theirs everywhere. */
export const Team: Story = {
  render: () => (
    <div className="flex gap-2">
      {["Mia Chen", "Ava Brooks", "Noah Patel", "Lena Fischer", "Kenji Sato", "佐藤 花子", "Omar Haddad"].map(
        (name) => (
          <Avatar key={name} name={name} />
        ),
      )}
    </div>
  ),
};
