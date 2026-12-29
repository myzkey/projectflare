import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor } from "storybook/test";
import { MarkdownView } from "./markdown-view";
import { ReferenceLink } from "./reference-link";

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

/** The tasks the story's references name; the app looks them up instead (core's findTaskReferences finds them). */
const referenced: Record<string, { key: string; title: string; done?: boolean }> = {
  "#12": { key: "PF-12", title: "Write the release notes" },
  "WEB-3": { key: "WEB-3", title: "Landing page", done: true },
};

/** A simple stand-in for the app's finder: `#123` and `KEY-123` after a space or at the start. */
const findReferences = (text: string) =>
  [...text.matchAll(/(?<=^|[\s(])(?:#|[A-Z][A-Z0-9]{1,5}-)[1-9][0-9]*/g)].map((match) => ({
    index: match.index,
    text: match[0],
  }));

/**
 * Task references (#12, WEB-3) as links the app renders, named by the task's key with its title on hover; one the
 * app knows no task for (#99), and those in code or links, stay as written.
 */
export const TaskReferences: Story = {
  args: {
    markdown:
      "Blocked by #12 and WEB-3 (done); #99 is unknown.\n\nNot in code: `#12`, nor in [a link #12](https://example.com).",
    references: {
      find: findReferences,
      render: (text) => {
        const task = referenced[text];
        return task ? (
          <ReferenceLink href={`/tasks/${task.key}`} title={task.title} done={task.done}>
            {task.key}
          </ReferenceLink>
        ) : null;
      },
    },
    onReferences: fn(),
  },
  play: async ({ args, canvas }) => {
    const link = canvas.getByRole("link", { name: "PF-12" });
    await expect(link).toHaveAttribute("href", "/tasks/PF-12");
    await expect(link).toHaveAttribute("title", "Write the release notes");
    await expect(canvas.getByRole("link", { name: "WEB-3" })).toHaveAttribute("data-reference-done");
    await expect(canvas.getByText(/#99 is unknown/)).toBeInTheDocument();
    await expect(canvas.getByText("#12", { selector: "code" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "a link #12" })).toHaveAttribute("href", "https://example.com");
    await waitFor(() => expect(args.onReferences).toHaveBeenLastCalledWith(["#12", "WEB-3", "#99"]));
  },
};
