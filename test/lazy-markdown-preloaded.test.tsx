// @vitest-environment jsdom
/**
 * The Markdown renderer and editor, with their code loaded ahead (as the app's tests and its idle prefetch do) and
 * never shown before in this file: React.lazy alone would still wait (suspend) the first time, and React then holds
 * back what follows a stand-in by up to 300 ms, effects included (which once made a test of task references flaky).
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MarkdownEditor, MarkdownView, preloadMarkdownEditor, preloadMarkdownView } from "../packages/ui/src";

beforeAll(() => Promise.all([preloadMarkdownView(), preloadMarkdownEditor()]), 30_000);
afterEach(cleanup);

describe("Markdown code loaded ahead", () => {
  it("renders Markdown at once, its references reported in the same pass", () => {
    const onReferences = vi.fn();
    const find = (text: string) => [...text.matchAll(/#\d+/g)].map((match) => ({ text: match[0], index: match.index }));
    render(
      <MarkdownView
        markdown="**bold** #12"
        references={{ find, render: (text) => text }}
        onReferences={onReferences}
      />,
    );
    expect(screen.getByText("bold", { selector: "strong" })).toBeTruthy();
    expect(onReferences).toHaveBeenCalledWith(["#12"]);
  });

  it("draws the editor at once, with no stand-in", () => {
    render(<MarkdownEditor name="body" ariaLabel="Body" placeholder="Body" />);
    expect(screen.getByRole("button", { name: "Heading" })).toBeTruthy();
  });
});
