import type { Meta, StoryObj } from "@storybook/react-vite";
import { http, HttpResponse } from "msw";
import { expect, waitFor } from "storybook/test";
import { apiHandlers, fixtures } from "@/shared/storybook";
import { TaskHoverDetails } from "./task-hover-details";

const description = "The legacy plan still shows the **old prices**. Hide it before the March billing run.";

const meta = {
  title: "App/Widgets/TaskHoverDetails",
  component: TaskHoverDetails,
  // As the project's list holds it: no description, which the card reads with the task on its own.
  args: { projectId: "website", task: fixtures.task({ description: null }) },
  parameters: {
    width: "narrow",
    msw: {
      handlers: [
        http.get("/api/tasks/:taskId", () => HttpResponse.json(fixtures.task({ description }))),
        ...apiHandlers,
      ],
    },
  },
} satisfies Meta<typeof TaskHoverDetails>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The description is read when the card opens, as plain text. */
export const ReadsTheDescription: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Update the pricing table")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        canvas.getByText("The legacy plan still shows the old prices. Hide it before the March billing run."),
      ).toBeInTheDocument(),
    );
  },
};

export const WithoutDescription: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("/api/tasks/:taskId", () => HttpResponse.json(fixtures.task({ description: null }))),
        ...apiHandlers,
      ],
    },
  },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("No description")).toBeInTheDocument());
  },
};
