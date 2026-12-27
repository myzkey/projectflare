import type { Meta, StoryObj } from "@storybook/react-vite";
import { Field, Select } from "@projectflare/ui";
import { expect } from "storybook/test";
import { apiHandlers } from "@/shared/storybook";
import { AssigneeOptions } from "./assignee-options";

const meta = {
  title: "App/Entities/AssigneeOptions",
  component: AssigneeOptions,
  args: { projectId: "website" },
  parameters: { msw: { handlers: apiHandlers } },
  render: (args) => (
    <div className="max-w-xs">
      <Field label="Assignee">
        <Select defaultValue={args.current?.id ?? ""}>
          <AssigneeOptions {...args} />
        </Select>
      </Field>
    </div>
  ),
} satisfies Meta<typeof AssigneeOptions>;

export default meta;
type Story = StoryObj<typeof meta>;

/** "Unassigned" and the project's members, loaded from the API. */
export const ProjectMembers: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("option", { name: "Lena Fischer" })).toBeInTheDocument();
    const names = canvas.getAllByRole("option").map((option) => option.textContent);
    await expect(names).toEqual(["Unassigned", "Mia Chen", "Noah Patel", "Lena Fischer", "Kenji Sato"]);
  },
};

/** Someone who has left the project stays listed as the current assignee, first. */
export const FormerMember: Story = {
  args: { current: { id: "user-omar", name: "Omar Haddad" } },
  play: async ({ canvas }) => {
    await canvas.findByRole("option", { name: "Lena Fischer" });
    await expect(canvas.getByRole("combobox", { name: "Assignee" })).toHaveValue("user-omar");
    await expect(canvas.getAllByRole("option")[1]).toHaveTextContent("Omar Haddad");
  },
};
