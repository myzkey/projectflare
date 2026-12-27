import type { Meta, StoryObj } from "@storybook/react-vite";
import { http, HttpResponse } from "msw";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import type { SavedView } from "@/shared/api";
import { apiHandlers, fixtures } from "@/shared/storybook";
import { SavedViewDialog } from "./saved-view-dialog";

/** What the story's API received (POST and PATCH /api/projects/:id/views). */
const viewSaved = fn();

const view: SavedView = {
  id: "view-1",
  project_id: "website",
  owner_user_id: fixtures.me.id,
  name: "My tasks this week",
  layout: "list",
  state: { version: 1, params: { assignee: "me", filter: "dueSoon" } },
  position: 1,
};

const meta = {
  title: "App/Features/SavedViewDialog",
  component: SavedViewDialog,
  args: { projectId: "website", onClose: fn(), layout: "board", state: { version: 1, params: { group: "status" } } },
  parameters: {
    msw: {
      handlers: [
        ...apiHandlers,
        http.get("/api/projects/:projectId/views", () => HttpResponse.json([view])),
        http.post("/api/projects/:projectId/views", async ({ request }) => {
          const body = (await request.json()) as Record<string, unknown>;
          viewSaved("create", body);
          return HttpResponse.json({ ...view, id: "view-2", ...body });
        }),
        http.patch("/api/projects/:projectId/views/:viewId", async ({ request, params }) => {
          const body = (await request.json()) as Record<string, unknown>;
          viewSaved("update", { viewId: params.viewId, ...body });
          return HttpResponse.json({ ...view, ...body });
        }),
      ],
    },
  },
} satisfies Meta<typeof SavedViewDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Saves the current query under a name; editors may share it with the project. */
export const SaveNew: Story = {
  play: async ({ args }) => {
    await expect(screen.getByRole("dialog", { name: "Save view" })).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Name" }), "Board by status");
    await userEvent.click(await screen.findByRole("checkbox", { name: "Share with the project's members" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(args.onClose).toHaveBeenCalledOnce());
    await expect(viewSaved).toHaveBeenCalledWith(
      "create",
      expect.objectContaining({ name: "Board by status", layout: "board", shared: true }),
    );
  },
};

export const Rename: Story = {
  args: { view },
  play: async ({ args }) => {
    const name = screen.getByRole("textbox", { name: "Name" });
    await expect(name).toHaveValue("My tasks this week");
    await userEvent.clear(name);
    await userEvent.type(name, "Due soon{enter}");
    await waitFor(() => expect(args.onClose).toHaveBeenCalledOnce());
    await expect(viewSaved).toHaveBeenCalledWith(
      "update",
      expect.objectContaining({ viewId: "view-1", name: "Due soon" }),
    );
  },
};

/** Viewers keep their views to themselves: no sharing. */
export const Viewer: Story = { args: { projectId: "finance" } };
