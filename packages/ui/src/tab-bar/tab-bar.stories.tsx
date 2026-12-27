import type { Meta, StoryObj } from "@storybook/react-vite";
import { Plus } from "lucide-react";
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";
import { TabAction, TabBar, TabItem } from "./tab-bar";

const tabs = [
  { value: "overview", label: "Overview" },
  { value: "tasks", label: "Tasks", count: 12, countLabel: "12 open" },
  { value: "inbox", label: "Inbox", count: 140, countLabel: "140 unread" },
  { value: "settings", label: "Settings" },
];

function ProjectTabs({
  onSelect,
  onAdd,
  withAction,
}: {
  onSelect(value: string): void;
  onAdd(): void;
  withAction: boolean;
}) {
  const [active, setActive] = useState("overview");
  return (
    <TabBar trailing={withAction ? <TabAction label="New view" icon={<Plus />} onClick={onAdd} /> : undefined}>
      {tabs.map((tab) => (
        <TabItem
          key={tab.value}
          active={active === tab.value}
          count={tab.count}
          countLabel={tab.countLabel}
          onClick={() => {
            setActive(tab.value);
            onSelect(tab.value);
          }}
        >
          {tab.label}
        </TabItem>
      ))}
    </TabBar>
  );
}

const meta = {
  title: "Navigation/TabBar",
  component: ProjectTabs,
  args: { onSelect: fn(), onAdd: fn(), withAction: true },
} satisfies Meta<typeof ProjectTabs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The active tab is marked with aria-current; counts over 99 show as 99+ and are read out with their label. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("button", { name: "Overview" })).toHaveAttribute("aria-current", "true");
    const inbox = canvas.getByRole("button", { name: /^Inbox/ });
    await expect(inbox).toHaveTextContent("99+");
    await expect(inbox).toHaveTextContent("(140 unread)");
    await userEvent.click(canvas.getByRole("button", { name: /^Tasks/ }));
    await expect(args.onSelect).toHaveBeenCalledWith("tasks");
    await expect(canvas.getByRole("button", { name: /^Tasks/ })).toHaveAttribute("aria-current", "true");
    await expect(canvas.getByRole("button", { name: "Overview" })).not.toHaveAttribute("aria-current");
    await userEvent.click(canvas.getByRole("button", { name: "New view" }));
    await expect(args.onAdd).toHaveBeenCalledOnce();
  },
};

export const WithoutAction: Story = { args: { withAction: false } };
