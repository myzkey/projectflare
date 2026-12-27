import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { ProgressBar } from "./progress-bar";

const meta = {
  title: "Data display/ProgressBar",
  component: ProgressBar,
  args: { value: 42 },
  argTypes: {
    value: { control: { type: "range", min: 0, max: 100 } },
    width: { control: "inline-radio", options: ["compact", "full"] },
  },
} satisfies Meta<typeof ProgressBar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Compact: Story = {};

export const FullWithCaption: Story = {
  args: { width: "full", value: 30, caption: "3/10 done" },
  decorators: [
    (Story) => (
      <div className="max-w-md">
        <Story />
      </div>
    ),
  ],
};

/** Values are rounded and kept between 0 and 100. */
export const OutOfRange: Story = {
  args: { value: 128.6 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("100%")).toBeInTheDocument();
  },
};

export const Empty: Story = {
  args: { value: -5 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("0%")).toBeInTheDocument();
  },
};
