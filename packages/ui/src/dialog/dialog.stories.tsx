import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "../button/button";
import { Field } from "../field/field";
import { Input } from "../input/input";
import { Dialog } from "./dialog";

type DemoProps = { title: string; size?: "md" | "lg"; onClose(): void; long?: boolean };

/** A button that opens the dialog, as on a page; closing it reports to onClose. */
function DialogDemo({ title, size, onClose, long = false }: DemoProps) {
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
    onClose();
  };
  return (
    <>
      <Button onClick={() => setOpen(true)}>New project</Button>
      <Dialog open={open} onClose={close} title={title} closeLabel="Close" size={size}>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            close();
          }}
        >
          <Field label="Project name">
            <Input placeholder="Website relaunch" />
          </Field>
          {long &&
            Array.from({ length: 30 }, (_, index) => (
              <p key={index} className="text-fg-muted">
                Paragraph {index + 1}: long content scrolls inside the dialog while its header stays in view.
              </p>
            ))}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button type="submit">Create</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

const meta = {
  title: "Overlays/Dialog",
  component: DialogDemo,
  args: { title: "New project", onClose: fn() },
} satisfies Meta<typeof DialogDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opening focuses the first field; Escape closes it and gives the focus back to the button. */
export const OpenAndEscape: Story = {
  play: async ({ args, canvas }) => {
    const opener = canvas.getByRole("button", { name: "New project" });
    await userEvent.click(opener);
    // Rendered on the page's body, outside the story's canvas.
    const dialog = await screen.findByRole("dialog", { name: "New project" });
    await expect(screen.getByRole("textbox", { name: "Project name" })).toHaveFocus();
    await expect(dialog).toHaveAttribute("aria-modal", "true");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await expect(args.onClose).toHaveBeenCalledOnce();
    await expect(opener).toHaveFocus();
  },
};

/** The header's close button and the backdrop (also named "Close", out of the tab order) both close it. */
export const CloseButtonAndBackdrop: Story = {
  play: async ({ args, canvas }) => {
    const opener = canvas.getByRole("button", { name: "New project" });
    const closeButton = (inDialog: boolean) => {
      const dialog = screen.getByRole("dialog");
      const button = screen.getAllByRole("button", { name: "Close" }).find((b) => dialog.contains(b) === inDialog);
      if (!button) throw new Error("No close button");
      return button;
    };

    await userEvent.click(opener);
    await userEvent.click(closeButton(true));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await userEvent.click(opener);
    await expect(closeButton(false)).toHaveAttribute("tabindex", "-1");
    await userEvent.click(closeButton(false));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await expect(args.onClose).toHaveBeenCalledTimes(2);
  },
};

export const Large: Story = { args: { size: "lg", title: "Import tasks from CSV" } };

export const LongContent: Story = { args: { long: true, title: "Project settings" } };
