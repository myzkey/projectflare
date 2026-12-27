import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { apiHandlers } from "@/shared/storybook";
import { CommandPalette } from "./command-palette";

const meta = {
  title: "App/Features/CommandPalette",
  component: CommandPalette,
  args: { open: true, onClose: fn(), onNewTask: fn() },
  parameters: { msw: { handlers: apiHandlers } },
} satisfies Meta<typeof CommandPalette>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Pages, projects and every task one can see; typing narrows them. */
export const Search: Story = {
  play: async () => {
    const input = screen.getByRole("combobox", { name: "Search or jump to" });
    await expect(input).toHaveFocus();
    await screen.findByRole("option", { name: /Crash when opening a notification offline/ });
    await expect(screen.getByRole("option", { name: /Website relaunch/ })).toBeInTheDocument();
    await userEvent.type(input, "pricing");
    await waitFor(() => expect(screen.getAllByRole("option")).toHaveLength(1));
    await expect(screen.getByRole("option")).toHaveTextContent("Update the pricing table");
    await userEvent.clear(input);
    await userEvent.type(input, "zzz");
    await expect(screen.getByText("Nothing matches")).toBeInTheDocument();
  },
};

/** The arrow keys move through the results and Enter picks one: here "New task", the fourth page. */
export const Keyboard: Story = {
  play: async ({ args }) => {
    await screen.findByRole("option", { name: /Website relaunch/ });
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    await expect(screen.getByRole("option", { name: "New task" })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    await expect(args.onNewTask).toHaveBeenCalledOnce();
  },
};

export const EscapeCloses: Story = {
  play: async ({ args }) => {
    await userEvent.keyboard("{Escape}");
    await expect(args.onClose).toHaveBeenCalledOnce();
  },
};
