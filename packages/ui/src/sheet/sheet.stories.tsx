import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "../button/button";
import { CheckboxField } from "../checkbox/checkbox";
import { Sheet, type SheetProps } from "./sheet";

type DemoProps = Pick<SheetProps, "title" | "variant"> & { onClose(): void; withFooter?: boolean };

function SheetDemo({ title, variant, onClose, withFooter = false }: DemoProps) {
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
    onClose();
  };
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Filters
      </Button>
      <Sheet
        open={open}
        onClose={close}
        title={title}
        closeLabel="Close"
        variant={variant}
        footer={
          withFooter ? (
            <Button fullWidth onClick={close}>
              Show 12 tasks
            </Button>
          ) : undefined
        }
      >
        <div className="grid gap-1">
          <CheckboxField label="Assigned to me" defaultChecked />
          <CheckboxField label="Due this week" />
          <CheckboxField label="Blocked" />
        </div>
      </Sheet>
    </>
  );
}

const meta = {
  title: "Overlays/Sheet",
  component: SheetDemo,
  args: { title: "Filter tasks", onClose: fn() },
  argTypes: { variant: { control: "inline-radio", options: ["bottom", "full", "start"] } },
} satisfies Meta<typeof SheetDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opening moves the focus into the sheet; Escape closes it and gives the focus back. */
export const Bottom: Story = {
  play: async ({ args, canvas }) => {
    const opener = canvas.getByRole("button", { name: "Filters" });
    await userEvent.click(opener);
    const sheet = screen.getByRole("dialog", { name: "Filter tasks" });
    await expect(sheet).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await expect(args.onClose).toHaveBeenCalledOnce();
    await expect(opener).toHaveFocus();
  },
};

export const WithFooter: Story = {
  args: { withFooter: true },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Filters" }));
    await userEvent.click(screen.getByRole("button", { name: "Show 12 tasks" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await expect(args.onClose).toHaveBeenCalledOnce();
  },
};

export const Full: Story = { args: { variant: "full", title: "PF-214 Update the pricing table" } };

export const Start: Story = { args: { variant: "start", title: "Wiki pages" } };
