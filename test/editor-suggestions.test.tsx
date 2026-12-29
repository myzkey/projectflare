// @vitest-environment jsdom

/**
 * The Markdown editor's suggestion lists (packages/ui SuggestionPlugin): a query typed at the caret opens a list of
 * what the app gives for it; ↑ ↓ move, Enter, Tab or a click write the chosen text, Escape closes and leaves the text,
 * and an input method's composition neither opens the list nor chooses with the Enter that commits it.
 */
// First, so the editor loads with what it needs of the DOM (see the file).
import "./support/editor-dom";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { $getRoot, $getSelection, $isRangeSelection, type LexicalEditor } from "lexical";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { type EditorSuggestionSource, MarkdownEditor, preloadMarkdownEditor } from "../packages/ui/src";
import { editorText, lexicalEditorOf, typeInEditor } from "./support/editor";

beforeAll(preloadMarkdownEditor, 30_000);
afterEach(cleanup);

const fruits = ["Apple", "Apricot", "Banana", "Cherry"];

/** An editor offering fruits after "%" (at the start of the text or after a space), as an app would. */
function Fruits(props: { queries?: (string | null)[] }) {
  const [query, setQuery] = useState<string | null>(null);
  const source: EditorSuggestionSource = {
    label: "Fruits",
    match: (text) => {
      const match = /(?:^|\s)%(\S*)$/.exec(text);
      return match ? { start: text.length - match[1].length - 1, query: match[1] } : null;
    },
    onQueryChange: (next) => {
      props.queries?.push(next);
      setQuery(next);
    },
    items: fruits
      .filter((name) => query !== null && name.toLowerCase().startsWith(query.toLowerCase()))
      .map((name) => ({ id: name, label: name, hint: name.slice(0, 2).toUpperCase(), text: `%${name} ` })),
    emptyLabel: "No fruit",
  };
  return (
    <form>
      <MarkdownEditor name="body" placeholder="Write" ariaLabel="Write" size="md" suggestions={[source]} />
    </form>
  );
}

async function editorOf(): Promise<{ root: HTMLElement; editor: LexicalEditor }> {
  const root = await screen.findByRole("textbox", { name: "Write" });
  return { root, editor: await lexicalEditorOf(root) };
}

const type = typeInEditor;
const textOf = editorText;

const hiddenBody = () => (document.querySelector('input[name="body"]') as HTMLInputElement).value;

describe("editor suggestions", () => {
  it("opens on the query, filters as it is typed, and closes when the query ends", async () => {
    const queries: (string | null)[] = [];
    render(<Fruits queries={queries} />);
    const { root, editor } = await editorOf();
    root.focus();
    type(editor, "I like ");
    expect(screen.queryByRole("listbox")).toBeNull();

    type(editor, "%");
    const list = await screen.findByRole("listbox", { name: "Fruits" });
    expect(
      within(list)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["APApple", "APApricot", "BABanana", "CHCherry"]);
    type(editor, "ap");
    await waitFor(() => expect(within(list).getAllByRole("option")).toHaveLength(2));
    expect(queries).toContain("ap");
    // The first is highlighted, and the editor points at it.
    const [first] = within(list).getAllByRole("option");
    expect(first.getAttribute("aria-selected")).toBe("true");
    expect(root.getAttribute("aria-activedescendant")).toBe(first.id);
    expect(root.getAttribute("aria-controls")).toBe(list.id);

    type(editor, "x");
    expect(await screen.findByRole("status")).toHaveProperty("textContent", "No fruit");
    type(editor, " ");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(queries.at(-1)).toBeNull();
  });

  it("chooses with the arrows and Enter, writing the item's text in place of the query", async () => {
    render(<Fruits />);
    const { root, editor } = await editorOf();
    root.focus();
    type(editor, "Eat %a");
    const list = await screen.findByRole("listbox", { name: "Fruits" });
    await waitFor(() => expect(within(list).getAllByRole("option")).toHaveLength(2));
    fireEvent.keyDown(root, { key: "ArrowDown" });
    await waitFor(() =>
      expect(
        within(list)
          .getByRole("option", { name: /Apricot/ })
          .getAttribute("aria-selected"),
      ).toBe("true"),
    );
    expect(root.getAttribute("aria-activedescendant")).toBe(within(list).getByRole("option", { name: /Apricot/ }).id);
    fireEvent.keyDown(root, { key: "ArrowUp" });
    fireEvent.keyDown(root, { key: "ArrowUp" });
    await waitFor(() =>
      expect(
        within(list)
          .getByRole("option", { name: /Apricot/ })
          .getAttribute("aria-selected"),
      ).toBe("true"),
    );
    fireEvent.keyDown(root, { key: "Enter" });
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(textOf(editor)).toBe("Eat %Apricot ");
    await waitFor(() => expect(hiddenBody()).toBe("Eat %Apricot "));
    // Typing goes on after it.
    type(editor, "now");
    expect(textOf(editor)).toBe("Eat %Apricot now");
  });

  it("chooses with Tab and with a click", async () => {
    render(<Fruits />);
    const { root, editor } = await editorOf();
    root.focus();
    type(editor, "%b");
    await screen.findByRole("option", { name: /Banana/ });
    fireEvent.keyDown(root, { key: "Tab" });
    await waitFor(() => expect(textOf(editor)).toBe("%Banana "));

    type(editor, "and %c");
    fireEvent.click(await screen.findByRole("option", { name: /Cherry/ }));
    await waitFor(() => expect(textOf(editor)).toBe("%Banana and %Cherry "));
    expect(screen.queryByRole("listbox")).toBeNull();
  });

  it("closes on Escape and leaves the text as typed, without the key reaching what holds the editor", async () => {
    const escapes = vi.fn();
    render(
      // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
      <div onKeyDown={(event) => event.key === "Escape" && escapes()}>
        <Fruits />
      </div>,
    );
    const { root, editor } = await editorOf();
    root.focus();
    type(editor, "%ch");
    await screen.findByRole("listbox", { name: "Fruits" });
    fireEvent.keyDown(root, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    expect(textOf(editor)).toBe("%ch");
    expect(escapes).not.toHaveBeenCalled();
    // Enter then is a new line, not a choice.
    fireEvent.keyDown(root, { key: "Enter" });
    expect(textOf(editor)).not.toContain("Cherry");
  });

  it("neither opens nor closes while an input method composes, and its committing Enter chooses nothing", async () => {
    render(<Fruits />);
    const { root, editor } = await editorOf();
    root.focus();
    type(editor, "x ");

    // Composing "%" does not open the list.
    fireEvent.compositionStart(root, { data: "" });
    expect(editor.isComposing()).toBe(true);
    type(editor, "%");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole("listbox")).toBeNull();
    // (jsdom passes for WebKit, where only an empty composition ends on compositionend: a cancelled one.)
    fireEvent.compositionEnd(root, { data: "" });
    expect(editor.isComposing()).toBe(false);

    type(editor, "%a");
    const list = await screen.findByRole("listbox", { name: "Fruits" });
    await waitFor(() => expect(within(list).getAllByRole("option")).toHaveLength(2));

    // The Enter that commits a composition chooses nothing: sent while composing, or just after it ended, marked as
    // composing (Chrome, Firefox) or with key code 229 (Safari).
    fireEvent.compositionStart(root, { data: "" });
    fireEvent.keyDown(root, { key: "Enter", isComposing: true });
    fireEvent.compositionEnd(root, { data: "" });
    fireEvent.keyDown(root, { key: "Enter", isComposing: true });
    fireEvent.keyDown(root, { key: "Enter", keyCode: 229 });
    fireEvent.keyDown(root, { key: "Tab", isComposing: true });
    expect(textOf(editor)).toBe("x %a");
    expect(screen.getByRole("listbox", { name: "Fruits" })).toBe(list);

    // Composing in an open list leaves it as it was until the composition ends.
    fireEvent.compositionStart(root, { data: "" });
    type(editor, "り");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByRole("listbox", { name: "Fruits" })).toBe(list);
    expect(within(list).getAllByRole("option")).toHaveLength(2);
    fireEvent.compositionEnd(root, { data: "" });

    // A plain Enter chooses.
    act(() => editor.update(() => $getRoot().selectEnd(), { discrete: true }));
    type(editor, " %b");
    await screen.findByRole("option", { name: /Banana/ });
    fireEvent.keyDown(root, { key: "Enter" });
    await waitFor(() => expect(textOf(editor)).toMatch(/%Banana $/));
  });

  it("offers nothing in code", async () => {
    render(<Fruits />);
    const { root, editor } = await editorOf();
    root.focus();
    act(() => {
      editor.update(
        () => {
          $getRoot().selectEnd();
          const selection = $getSelection();
          if ($isRangeSelection(selection)) {
            selection.formatText("code");
            selection.insertText("%a");
          }
        },
        { discrete: true },
      );
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByRole("listbox")).toBeNull();
  });
});
