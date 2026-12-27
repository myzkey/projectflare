import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";
import { Field } from "../field/field";
import { Select } from "./select";

const meta = {
  title: "Forms/Select",
  component: Select,
  args: { defaultValue: "todo", onChange: fn() },
  render: (args) => (
    <div className="max-w-xs">
      <Field label="Status">
        <Select {...args}>
          <option value="todo">To do</option>
          <option value="doing">In progress</option>
          <option value="hold">On hold</option>
          <option value="done">Done</option>
        </Select>
      </Field>
    </div>
  ),
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas }) => {
    const select = canvas.getByRole("combobox", { name: "Status" });
    await expect(select).toHaveValue("todo");
    await userEvent.selectOptions(select, "In progress");
    await expect(select).toHaveValue("doing");
    await expect(args.onChange).toHaveBeenCalledOnce();
  },
};

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("combobox", { name: "Status" })).toBeDisabled();
  },
};
