import type { Meta, StoryObj } from "@storybook/react-vite";
import { http, HttpResponse } from "msw";
import { expect, fn, userEvent, waitFor } from "storybook/test";
import { apiHandlers, fixtures } from "@/shared/storybook";
import { StatusSelect } from "./status-select";

/** What the story's API received for the task (PATCH /api/tasks/:id). */
const taskPatched = fn();

const meta = {
  title: "App/Features/StatusSelect",
  component: StatusSelect,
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
} satisfies Meta<typeof StatusSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The project's statuses; moving to a done status saves it with a progress of 100. */
export const Editable: Story = {
  play: async ({ canvas }) => {
    // Rebuilt once the statuses arrive (see the component), and enabled once the person's role is known.
    await canvas.findByRole("option", { name: "Done" });
    await waitFor(() => expect(canvas.getByRole("combobox", { name: "Status" })).toBeEnabled());
    const select = canvas.getByRole("combobox", { name: "Status" });
    await expect(select).toHaveValue("in_progress");
    await userEvent.selectOptions(select, "done");
    await waitFor(() => expect(taskPatched).toHaveBeenCalledWith({ status: "done", progress: 100 }));
  },
};

/** Viewers see the status but cannot change it. */
export const Viewer: Story = {
  args: { task: fixtures.task({ project_id: "finance", task_key: "FIN-7", status: "review" }) },
};

export const ReadOnly: Story = {
  args: { readOnly: true },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("In Progress")).toBeInTheDocument();
    await expect(canvas.queryByRole("combobox")).not.toBeInTheDocument();
  },
};
