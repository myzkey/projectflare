import type { Meta, StoryObj } from "@storybook/react-vite";
import { http, HttpResponse } from "msw";
import { expect, fn, userEvent, waitFor } from "storybook/test";
import { apiHandlers, fixtures } from "@/shared/storybook";
import { PrioritySelect } from "./priority-select";

const taskPatched = fn();

const meta = {
  title: "App/Features/PrioritySelect",
  component: PrioritySelect,
  args: { task: fixtures.task() },
  parameters: {
    msw: {
      handlers: [
        ...apiHandlers,
        http.patch("/api/tasks/:taskId", async ({ request }) => {
          const patch = (await request.json()) as Record<string, unknown>;
          taskPatched(patch);
          return HttpResponse.json({ ...fixtures.task(), ...patch });
        }),
      ],
    },
  },
} satisfies Meta<typeof PrioritySelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Editable: Story = {
  play: async ({ canvas }) => {
    const select = canvas.getByRole("combobox", { name: "Priority" });
    await waitFor(() => expect(select).toBeEnabled());
    await expect(select).toHaveValue("high");
    await userEvent.selectOptions(select, "urgent");
    await waitFor(() => expect(taskPatched).toHaveBeenCalledWith({ priority: "urgent" }));
  },
};

/** Viewers see the priority but cannot change it. */
export const Viewer: Story = { args: { task: fixtures.task({ project_id: "finance", priority: "low" }) } };

export const ReadOnly: Story = {
  args: { readOnly: true, task: fixtures.task({ priority: "urgent" }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("urgent")).toBeInTheDocument();
    await expect(canvas.queryByRole("combobox")).not.toBeInTheDocument();
  },
};
