/**
 * Writing in the Markdown editor (Lexical) from a test: jsdom has no text input of its own, so text goes in through
 * the editor, at the caret, as typing puts it there.
 */
import { act, waitFor } from "@testing-library/react";
import { $getRoot, $getSelection, $isRangeSelection, type LexicalEditor } from "lexical";
import { expect } from "vitest";

/** The editor behind a contenteditable the Markdown editor drew. */
export async function lexicalEditorOf(root: HTMLElement): Promise<LexicalEditor> {
  const element = root as HTMLElement & { __lexicalEditor?: LexicalEditor };
  await waitFor(() => expect(element.__lexicalEditor).toBeTruthy());
  return element.__lexicalEditor as LexicalEditor;
}

/** Types text at the caret (the end of the text when nothing is selected yet). */
export function typeInEditor(editor: LexicalEditor, text: string) {
  act(() => {
    editor.update(
      () => {
        let selection = $getSelection();
        if (!$isRangeSelection(selection)) {
          $getRoot().selectEnd();
          selection = $getSelection();
        }
        if ($isRangeSelection(selection)) selection.insertText(text);
      },
      { discrete: true },
    );
  });
}

/** The editor's text, as plain text. */
export function editorText(editor: LexicalEditor) {
  return editor.getEditorState().read(() => $getRoot().getTextContent());
}
