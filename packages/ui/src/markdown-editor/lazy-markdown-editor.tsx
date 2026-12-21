import { lazy, Suspense } from "react";
import { type EditorSize, editorInputClass, editorShellClass, editorToolbarClass } from "./editor-styles";

const MarkdownEditor = lazy(() => import("./markdown-editor"));

export function LazyMarkdownEditor(props: {
  name: string;
  value?: string | null;
  placeholder: string;
  ariaLabel: string;
  /** sm: one-line composer, md: short description, lg: full document. */
  size?: EditorSize;
  onUploadFiles?: (files: File[]) => Promise<string[]>;
  onMarkdownChange?: (markdown: string) => void;
}) {
  return (
    <Suspense fallback={<EditorFallback size={props.size} placeholder={props.placeholder} />}>
      <MarkdownEditor {...props} />
    </Suspense>
  );
}

function EditorFallback(props: { size?: EditorSize; placeholder: string }) {
  return (
    <div className={editorShellClass}>
      <div className={editorToolbarClass}>
        <span className="h-3.5 w-36 rounded bg-zinc-200/70" />
      </div>
      <div className={editorInputClass(props.size)}>
        <span className="text-zinc-400">{props.placeholder}</span>
      </div>
    </div>
  );
}
