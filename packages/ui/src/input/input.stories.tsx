import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent } from "storybook/test";
import { Field } from "../field/field";
import { Input } from "./input";

const meta = {
  title: "Forms/Input",
  component: Input,
  args: { "aria-label": "Task title", placeholder: "What needs doing?", onChange: fn() },
  argTypes: { width: { control: "inline-radio", options: ["full", "medium", "short", "date"] } },
} satisfies Meta<typeof Input>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas }) => {
    const input = canvas.getByRole("textbox", { name: "Task title" });
    await userEvent.type(input, "Ship the release");
    await expect(input).toHaveValue("Ship the release");
    await expect(args.onChange).toHaveBeenCalledTimes("Ship the release".length);
  },
};

/** Inside a <Field>, its visible label names the input. */
export const InField: Story = {
  args: { "aria-label": undefined, defaultValue: "Website relaunch" },
  render: (args) => (
    <div className="max-w-sm">
      <Field label="Project name" hint="Shown in the sidebar and on every task.">
        <Input {...args} />
      </Field>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Project name" })).toHaveValue("Website relaunch");
  },
};

export const Invalid: Story = {
  args: { "aria-label": undefined, defaultValue: "a" },
  render: (args) => (
    <div className="max-w-sm">
      <Field label="Handle" error="Use at least 2 letters.">
        <Input {...args} aria-invalid />
      </Field>
    </div>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Handle" })).toBeInvalid();
    await expect(canvas.getByRole("alert")).toHaveTextContent("Use at least 2 letters.");
  },
};

export const Medium: Story = {
  args: { width: "medium", type: "search", "aria-label": "Search tasks", placeholder: "Search" },
};

export const DueDate: Story = {
  args: { width: "date", type: "date", "aria-label": "Due date", defaultValue: "2026-12-31" },
};

export const ReadOnly: Story = { args: { readOnly: true, defaultValue: "PF-128" } };

export const Disabled: Story = {
  args: { disabled: true, defaultValue: "Locked" },
  play: async ({ args, canvas }) => {
    const input = canvas.getByRole("textbox", { name: "Task title" });
    await expect(input).toBeDisabled();
    await userEvent.type(input, "more");
    await expect(input).toHaveValue("Locked");
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};
