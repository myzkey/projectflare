import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { Field } from "../field/field";
import { Textarea } from "./textarea";

const meta = {
  title: "Forms/Textarea",
  component: Textarea,
  args: { placeholder: "What is this project about?" },
  render: (args) => (
    <div className="max-w-md">
      <Field label="Description">
        <Textarea {...args} />
      </Field>
    </div>
  ),
} satisfies Meta<typeof Textarea>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  play: async ({ canvas }) => {
    const textarea = canvas.getByRole("textbox", { name: "Description" });
    await expect(textarea).toHaveAttribute("rows", "4");
    await userEvent.type(textarea, "First line{enter}Second line");
    await expect(textarea).toHaveValue("First line\nSecond line");
  },
};

export const LongText: Story = {
  args: {
    defaultValue:
      "The relaunch moves the marketing site to the new design system.\n\nScope: the home page, pricing, the blog index and the changelog. Out of scope: the docs, which move next quarter.\n\nRisks: the pricing page depends on the billing API, which changes in March.",
    rows: 6,
  },
};

export const Disabled: Story = {
  args: { disabled: true, defaultValue: "Only owners can edit the description." },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Description" })).toBeDisabled();
  },
};
