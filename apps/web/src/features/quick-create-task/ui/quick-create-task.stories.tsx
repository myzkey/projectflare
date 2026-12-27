import type { Meta, StoryObj } from "@storybook/react-vite";
import { http, HttpResponse } from "msw";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { apiHandlers, fixtures } from "@/shared/storybook";
import { QuickCreateTask } from "./quick-create-task";

/** What the story's API received for a new task (POST /api/projects/:id/tasks). */
const taskCreated = fn();

const meta = {
  title: "App/Features/QuickCreateTask",
  component: QuickCreateTask,
  args: { open: true, onClose: fn(), projectId: "website" },
  parameters: {
    msw: {
      handlers: [
        ...apiHandlers,
        http.post("/api/projects/:projectId/tasks", async ({ request, params }) => {
          const body = (await request.json()) as { title: string };
          taskCreated(params.projectId, body);
          return HttpResponse.json(fixtures.task({ id: "task-216", task_key: "WEB-216", title: body.title }));
        }),
      ],
    },
  },
} satisfies Meta<typeof QuickCreateTask>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A title alone adds the task to the current project, in its first status, and closes the dialog. */
export const AddTask: Story = {
  play: async ({ args }) => {
    // The projects one can add tasks to: not the one where the person is a viewer.
    const project = await screen.findByRole("combobox", { name: "Project" });
    await screen.findByRole("option", { name: "Mobile app" });
    const add = screen.getByRole("button", { name: "Add" });
    await expect(add).toBeDisabled();
    await expect(screen.queryByRole("option", { name: "Finance reporting" })).not.toBeInTheDocument();
    await expect(project).toHaveValue("website");

    await userEvent.type(screen.getByRole("textbox", { name: "Task title" }), "Add the EU price notice");
    await expect(add).toBeEnabled();
    await userEvent.click(add);
    await waitFor(() => expect(args.onClose).toHaveBeenCalledOnce());
    await expect(taskCreated).toHaveBeenCalledWith(
      "website",
      expect.objectContaining({ title: "Add the EU price notice", status: "todo" }),
    );
  },
};

/** "Add another" keeps the dialog open, emptied for the next title. */
export const AddAnother: Story = {
  args: { projectId: "mobile" },
  play: async ({ args }) => {
    await screen.findByRole("option", { name: "Mobile app" });
    await expect(screen.getByRole("combobox", { name: "Project" })).toHaveValue("mobile");
    await userEvent.click(screen.getByRole("checkbox", { name: "Add another" }));
    const title = screen.getByRole("textbox", { name: "Task title" });
    await userEvent.type(title, "Fix the offline banner{enter}");
    await waitFor(() => expect(taskCreated).toHaveBeenCalledOnce());
    await waitFor(() => expect(title).toHaveValue(""));
    await expect(args.onClose).not.toHaveBeenCalled();
  },
};
