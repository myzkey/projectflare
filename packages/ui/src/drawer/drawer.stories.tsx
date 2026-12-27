import type { Meta, StoryObj } from "@storybook/react-vite";
import { Link2 } from "lucide-react";
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { Button } from "../button/button";
import { IconButton } from "../icon-button/icon-button";
import { Textarea } from "../textarea/textarea";
import { Drawer } from "./drawer";

type DemoProps = { title: string; onClose(): void; withActions?: boolean; withFooter?: boolean };

function DrawerDemo({ title, onClose, withActions = false, withFooter = false }: DemoProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Open task
      </Button>
      <Drawer
        open={open}
        onClose={() => {
          setOpen(false);
          onClose();
        }}
        title={title}
        closeLabel="Close"
        actions={withActions ? <IconButton variant="ghost" label="Copy link" icon={<Link2 />} /> : undefined}
        footer={withFooter ? <Textarea aria-label="Comment" placeholder="Write a comment" rows={2} /> : undefined}
      >
        <p className="text-fg-muted">
          Customers on the legacy plan see the old pricing table. Move them to the new table before the March billing
          run.
        </p>
      </Drawer>
    </>
  );
}

const meta = {
  title: "Overlays/Drawer",
  component: DrawerDemo,
  args: { title: "PF-214 Update the pricing table", onClose: fn() },
} satisfies Meta<typeof DrawerDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OpenAndEscape: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Open task" }));
    await expect(screen.getByRole("dialog", { name: "PF-214 Update the pricing table" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await expect(args.onClose).toHaveBeenCalledOnce();
  },
};

export const WithActionsAndFooter: Story = {
  args: { withActions: true, withFooter: true },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Open task" }));
    const dialog = screen.getByRole("dialog");
    await expect(dialog).toContainElement(screen.getByRole("button", { name: "Copy link" }));
    await expect(dialog).toContainElement(screen.getByRole("textbox", { name: "Comment" }));
  },
};

export const LongTitle: Story = {
  args: { title: "PF-215 Investigate why the nightly export to the data warehouse sometimes skips archived projects" },
};
