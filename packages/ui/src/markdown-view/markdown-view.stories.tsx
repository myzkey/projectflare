import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor } from "storybook/test";
import { MarkdownView } from "./markdown-view";

const checklist = `# Release checklist

Ship **0.5** once every item below is done. See the [release guide](https://example.com/releases).

## Before

- [x] Update \`CHANGELOG.md\`
- [ ] Run the migrations on staging
- [ ] ~~Email beta users~~ (moved to the newsletter)

## Commands

\`\`\`sh
pnpm check
pnpm deploy
\`\`\`

| Step | Owner | Due |
| --- | --- | --- |
| Changelog | Mia | Mon |
| Staging | Noah | Tue |

> Roll back with the previous tag if the health check fails.

## Before
`;

const meta = {
  title: "Content/MarkdownView",
  component: MarkdownView,
  args: { markdown: checklist },
  argTypes: { size: { control: "inline-radio", options: ["sm", "md"] } },
  decorators: [
    (Story) => (
      <div className="max-w-2xl rounded-lg border border-line bg-surface p-5">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof MarkdownView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Comments and descriptions: GitHub tables, task lists and strikethrough. */
export const Comment: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { level: 1, name: "Release checklist" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "release guide" })).toHaveAttribute(
      "href",
      "https://example.com/releases",
    );
    const boxes = canvas.getAllByRole("checkbox");
    await expect(boxes).toHaveLength(3);
    await expect(boxes[0]).toBeChecked();
    await expect(canvas.getByRole("table")).toBeInTheDocument();
  },
};

/** Documents, with headings given ids and reported for an outline (repeated headings get unique ids). */
export const DocumentWithOutline: Story = {
  args: { size: "md", onHeadings: fn() },
  play: async ({ args, canvas }) => {
    await waitFor(() => expect(args.onHeadings).toHaveBeenCalled());
    const ids = canvas.getAllByRole("heading").map((heading) => heading.id);
    await expect(new Set(ids).size).toBe(ids.length);
    await expect(args.onHeadings).toHaveBeenLastCalledWith(
      expect.arrayContaining([expect.objectContaining({ text: "Release checklist", level: 1 })]),
    );
  },
};

/** Raw HTML in the source is not rendered. */
export const RawHtmlIgnored: Story = {
  args: { markdown: 'Hello <script>alert("x")</script><b>bold</b>' },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("script")).toBeNull();
    await expect(canvasElement.querySelector("b")).toBeNull();
  },
};
