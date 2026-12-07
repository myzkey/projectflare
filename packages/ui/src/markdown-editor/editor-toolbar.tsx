import { $createCodeNode } from "@lexical/code";
import { TOGGLE_LINK_COMMAND } from "@lexical/link";
import { INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND } from "@lexical/list";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $createHeadingNode, $createQuoteNode } from "@lexical/rich-text";
import { $setBlocksType } from "@lexical/selection";
import { $getSelection, $isRangeSelection, FORMAT_TEXT_COMMAND, type LexicalEditor } from "lexical";
import { Bold, Code, Heading2, Italic, Link, List, ListOrdered, Quote } from "lucide-react";
import type { ReactNode } from "react";
import { editorToolbarClass } from "./editor-styles";

export function EditorToolbar() {
  const [editor] = useLexicalComposerContext();

  return (
    <div className={editorToolbarClass} role="toolbar" aria-label="Markdown tools">
      <ToolbarButton label="Bold" onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "bold")}>
        <Bold size={15} />
      </ToolbarButton>
      <ToolbarButton label="Italic" onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "italic")}>
        <Italic size={15} />
      </ToolbarButton>
      <ToolbarButton label="Inline code" onClick={() => editor.dispatchCommand(FORMAT_TEXT_COMMAND, "code")}>
        <Code size={15} />
      </ToolbarButton>
      <ToolbarButton label="Heading" onClick={() => setBlock(editor, "heading")}>
        <Heading2 size={15} />
      </ToolbarButton>
      <ToolbarButton label="Quote" onClick={() => setBlock(editor, "quote")}>
        <Quote size={15} />
      </ToolbarButton>
      <ToolbarButton label="Code block" onClick={() => setBlock(editor, "code")}>
        <Code size={15} />
      </ToolbarButton>
      <ToolbarButton
        label="Bullet list"
        onClick={() => editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND, undefined)}
      >
        <List size={15} />
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list"
        onClick={() => editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND, undefined)}
      >
        <ListOrdered size={15} />
      </ToolbarButton>
      <ToolbarButton
        label="Link"
        onClick={() => {
          const url = window.prompt("URL");
          if (url !== null) editor.dispatchCommand(TOGGLE_LINK_COMMAND, url.trim() || null);
        }}
      >
        <Link size={15} />
      </ToolbarButton>
    </div>
  );
}

function ToolbarButton(props: { label: string; onClick(): void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      className="inline-flex size-7 shrink-0 items-center justify-center rounded text-zinc-500 transition hover:bg-zinc-200/60 hover:text-zinc-900"
      onMouseDown={(event) => event.preventDefault()}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

function setBlock(editor: LexicalEditor, block: "heading" | "quote" | "code") {
  editor.update(() => {
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) return;
    if (block === "heading") $setBlocksType(selection, () => $createHeadingNode("h2"));
    if (block === "quote") $setBlocksType(selection, () => $createQuoteNode());
    if (block === "code") $setBlocksType(selection, () => $createCodeNode());
  });
}
