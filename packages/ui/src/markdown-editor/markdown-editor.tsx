import { CodeNode } from "@lexical/code";
import { AutoLinkNode, LinkNode } from "@lexical/link";
import { ListItemNode, ListNode } from "@lexical/list";
import { $convertFromMarkdownString, $convertToMarkdownString } from "@lexical/markdown";
import { AutoLinkPlugin } from "@lexical/react/LexicalAutoLinkPlugin";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { LinkPlugin } from "@lexical/react/LexicalLinkPlugin";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { MarkdownShortcutPlugin } from "@lexical/react/LexicalMarkdownShortcutPlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";
import {
  $createParagraphNode,
  $getRoot,
  $getSelection,
  $isRangeSelection,
  COMMAND_PRIORITY_EDITOR,
  createCommand,
  type LexicalEditor,
} from "lexical";
import { useEffect, useMemo, useRef, useState } from "react";
import { type EditorSize, editorInputClass, editorShellClass } from "./editor-styles";
import { editorTheme } from "./editor-theme";
import { EditorToolbar } from "./editor-toolbar";
import { INSERT_MARKDOWN_EVENT } from "./insert-markdown-snippet";
import { $createRawMarkdownNode, markdownTransformers, RawMarkdownNode } from "./raw-markdown-node";

export const INSERT_MARKDOWN_SNIPPET_COMMAND = createCommand<string>("INSERT_MARKDOWN_SNIPPET_COMMAND");

const autoLinkMatchers = [
  (text: string) => {
    const match = /(https?:\/\/[^\s]+)/.exec(text);
    return match
      ? {
          index: match.index,
          length: match[0].length,
          text: match[0],
          url: match[0],
        }
      : null;
  },
];

export function MarkdownEditor(props: {
  name: string;
  value?: string | null;
  placeholder: string;
  ariaLabel: string;
  size?: EditorSize;
  onUploadFiles?: (files: File[]) => Promise<string[]>;
  /** Called with the Markdown after each change (for drafts); the form still submits the hidden input. */
  onMarkdownChange?: (markdown: string) => void;
}) {
  const initialMarkdown = props.value ?? "";
  const [markdown, setMarkdown] = useState(initialMarkdown);
  const onMarkdownChange = useRef(props.onMarkdownChange);
  useEffect(() => {
    onMarkdownChange.current = props.onMarkdownChange;
  });
  useEffect(() => {
    if (markdown !== initialMarkdown) onMarkdownChange.current?.(markdown);
  }, [markdown, initialMarkdown]);
  const initialConfig = useMemo(
    () => ({
      namespace: `ProjectFlareMarkdownEditor-${props.name}`,
      theme: editorTheme,
      nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, CodeNode, LinkNode, AutoLinkNode, RawMarkdownNode],
      onError: (error: Error) => {
        throw error;
      },
      editorState: () => $convertFromMarkdownString(initialMarkdown, markdownTransformers),
    }),
    [initialMarkdown, props.name],
  );

  return (
    <div className={editorShellClass}>
      <input type="hidden" name={props.name} value={markdown} />
      <LexicalComposer initialConfig={initialConfig}>
        <EditorToolbar />
        <RichTextPlugin
          contentEditable={
            <ContentEditable
              className={editorInputClass(props.size)}
              aria-label={props.ariaLabel}
              aria-placeholder={props.placeholder}
              placeholder={
                <div className="pointer-events-none absolute top-[2.85rem] start-3 text-zinc-400">
                  {props.placeholder}
                </div>
              }
            />
          }
          ErrorBoundary={LexicalErrorBoundary}
        />
        <HistoryPlugin />
        <ListPlugin />
        <LinkPlugin />
        <AutoLinkPlugin matchers={autoLinkMatchers} />
        <MarkdownShortcutPlugin transformers={markdownTransformers} />
        <OnChangePlugin
          ignoreSelectionChange={true}
          onChange={(editorState) => {
            editorState.read(() => setMarkdown($convertToMarkdownString(markdownTransformers)));
          }}
        />
        <MarkdownSnippetPlugin name={props.name} onMarkdownChange={setMarkdown} />
        <MediaPastePlugin onUploadFiles={props.onUploadFiles} onMarkdownChange={setMarkdown} />
        <FormResetPlugin markdown={initialMarkdown} onReset={setMarkdown} />
      </LexicalComposer>
    </div>
  );
}

export default MarkdownEditor;

function MarkdownSnippetPlugin(props: { name: string; onMarkdownChange(markdown: string): void }) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    return editor.registerCommand(
      INSERT_MARKDOWN_SNIPPET_COMMAND,
      (markdown) => {
        editor.update(() => insertMarkdownText(markdown), {
          onUpdate: () => syncMarkdownState(editor, props.onMarkdownChange),
        });
        return true;
      },
      COMMAND_PRIORITY_EDITOR,
    );
  }, [editor, props.onMarkdownChange]);

  useEffect(() => {
    const insert = (event: Event) => {
      const detail = (event as CustomEvent<{ target?: string; markdown?: string }>).detail;
      if (!detail?.markdown || detail.target !== props.name) return;
      editor.dispatchCommand(INSERT_MARKDOWN_SNIPPET_COMMAND, detail.markdown);
    };
    window.addEventListener(INSERT_MARKDOWN_EVENT, insert);
    return () => window.removeEventListener(INSERT_MARKDOWN_EVENT, insert);
  }, [editor, props.name]);

  return null;
}

function syncMarkdownState(editor: LexicalEditor, onMarkdownChange: (markdown: string) => void) {
  editor.getEditorState().read(() => onMarkdownChange($convertToMarkdownString(markdownTransformers)));
}

/**
 * Adds the snippet (e.g. an image link) as its own paragraph after the block the caret is in,
 * so it never splits a heading or a list item.
 */
function insertMarkdownText(markdown: string) {
  const paragraph = $createParagraphNode();
  paragraph.append($createRawMarkdownNode(markdown));

  const selection = $getSelection();
  const block = $isRangeSelection(selection) ? selection.anchor.getNode().getTopLevelElement() : null;
  if (block) block.insertAfter(paragraph);
  else $getRoot().append(paragraph);
  paragraph.selectEnd();
}

function MediaPastePlugin(props: {
  onUploadFiles?: (files: File[]) => Promise<string[]>;
  onMarkdownChange(markdown: string): void;
}) {
  const [editor] = useLexicalComposerContext();

  const { onUploadFiles, onMarkdownChange } = props;
  useEffect(() => {
    if (!onUploadFiles) return;
    const root = editor.getRootElement();
    if (!root) return;

    const uploadAndInsert = async (files: File[]) => {
      const markdownSnippets = await onUploadFiles?.(files);
      for (const markdown of markdownSnippets ?? []) {
        editor.update(() => insertMarkdownText(markdown), {
          onUpdate: () => syncMarkdownState(editor, onMarkdownChange),
        });
      }
    };

    const onPaste = (event: ClipboardEvent) => {
      const files = mediaFilesFromItems(event.clipboardData?.items);
      if (!files.length) return;
      event.preventDefault();
      void uploadAndInsert(files);
    };

    const onDrop = (event: DragEvent) => {
      const files = mediaFilesFromList(event.dataTransfer?.files);
      if (!files.length) return;
      event.preventDefault();
      void uploadAndInsert(files);
    };

    const onDragOver = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };

    root.addEventListener("paste", onPaste);
    root.addEventListener("drop", onDrop);
    root.addEventListener("dragover", onDragOver);
    return () => {
      root.removeEventListener("paste", onPaste);
      root.removeEventListener("drop", onDrop);
      root.removeEventListener("dragover", onDragOver);
    };
  }, [editor, onUploadFiles, onMarkdownChange]);

  return null;
}

function mediaFilesFromItems(items?: DataTransferItemList | null): File[] {
  if (!items) return [];
  const files: File[] = [];
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    if (item.kind !== "file") continue;
    const file = item.getAsFile();
    if (file && isSupportedMediaFile(file)) files.push(file);
  }
  return files;
}

function mediaFilesFromList(list?: FileList | null): File[] {
  if (!list) return [];
  return Array.from(list).filter(isSupportedMediaFile);
}

function isSupportedMediaFile(file: File) {
  return file.type.startsWith("image/") || file.type.startsWith("video/");
}

function FormResetPlugin(props: { markdown: string; onReset(markdown: string): void }) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    const root = editor.getRootElement();
    const form = root?.closest("form");
    if (!form) return;

    const resetEditor = () => {
      window.setTimeout(() => {
        editor.update(() => {
          $getRoot().clear();
          $convertFromMarkdownString(props.markdown, markdownTransformers);
        });
        props.onReset(props.markdown);
      }, 0);
    };

    form.addEventListener("reset", resetEditor);
    return () => form.removeEventListener("reset", resetEditor);
  }, [editor, props]);

  return null;
}
