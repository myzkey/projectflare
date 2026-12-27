import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";
import { Switch, type SwitchProps } from "./switch";

/** Holds the state, as a page does, and reports each change to the story's onChange. */
function ControlledSwitch(props: SwitchProps) {
  const [checked, setChecked] = useState(props.checked);
  return (
    <Switch
      {...props}
      checked={checked}
      onChange={(next) => {
        setChecked(next);
        props.onChange(next);
      }}
    />
  );
}

const meta = {
  title: "Forms/Switch",
  component: Switch,
  args: { label: "Run this rule", checked: false, onChange: fn() },
  render: (args) => <ControlledSwitch {...args} />,
} satisfies Meta<typeof Switch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {
  play: async ({ args, canvas }) => {
    const toggle = canvas.getByRole("switch", { name: "Run this rule" });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect(args.onChange).toHaveBeenLastCalledWith(true);
    // Space toggles it from the keyboard, as for any button.
    await userEvent.keyboard(" ");
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(args.onChange).toHaveBeenLastCalledWith(false);
  },
};

export const On: Story = { args: { checked: true } };

/** The label is only the accessible name and the tooltip, e.g. in a table row. */
export const HiddenLabel: Story = {
  args: { hideLabel: true, label: "Enable “Close stale issues”" },
  play: async ({ canvas }) => {
    const toggle = canvas.getByRole("switch", { name: "Enable “Close stale issues”" });
    await expect(toggle).toHaveAttribute("title", "Enable “Close stale issues”");
    await expect(toggle).not.toHaveTextContent("Close stale issues");
  },
};

export const Disabled: Story = {
  args: { disabled: true, checked: true },
  play: async ({ args, canvas }) => {
    const toggle = canvas.getByRole("switch", { name: "Run this rule" });
    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};
