import { type RefObject, Suspense, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../lib/cn";
import { lazyComponent } from "../lib/lazy-component";
import { editorInputClass, editorShellClass, editorToolbarClass } from "./editor-styles";
import type { MarkdownEditorProps } from "./markdown-editor";

const { Component: MarkdownEditor, preload: preloadEditor } = lazyComponent(() =>
  import("./markdown-editor").then((module) => module.default),
);

/** Starts loading the editor's code now (tests load it ahead, so no test waits for it). */
export function preloadMarkdownEditor(): Promise<unknown> {
  return preloadEditor();
}

export function LazyMarkdownEditor(props: MarkdownEditorProps) {
  // The header (e.g. a document's title and settings) is drawn once, here, into a node of its own that the stand-in
  // and then the editor take in at their header's place. Drawn by each of them, React would make it anew when the
  // editor arrives, and what was typed or opened in it meanwhile would be lost.
  const [host] = useState(() => (typeof document === "undefined" ? null : createHeaderHost()));
  const focusedRef = useRef<HTMLElement | null>(null);
  const hasHeader = props.header !== undefined && props.header !== null && props.header !== false;
  const header = host && hasHeader ? <HeaderSlot host={host} focusedRef={focusedRef} /> : props.header;
  return (
    <>
      <Suspense fallback={<EditorFallback {...props} header={header} />}>
        <MarkdownEditor {...props} header={header} />
      </Suspense>
      {/* After the slot, so the node is in the page by the time the header's own effects run. */}
      {host && hasHeader && createPortal(props.header, host)}
    </>
  );
}

function createHeaderHost() {
  const host = document.createElement("div");
  // No box of its own: the header's parts lay out as if they were where the slot is.
  host.style.display = "contents";
  return host;
}

/** Where the header's node goes; it moves from the stand-in's slot to the editor's, focus and all. */
function HeaderSlot(props: { host: HTMLElement; focusedRef: RefObject<HTMLElement | null> }) {
  const slot = useRef<HTMLDivElement>(null);
  const { host, focusedRef } = props;
  useLayoutEffect(() => {
    const element = slot.current;
    if (!element) return;
    element.appendChild(host);
    // Taken out of the page, a focused field loses its focus: give it back.
    if (focusedRef.current?.isConnected) focusedRef.current.focus({ preventScroll: true });
    focusedRef.current = null;
    return () => {
      const active = host.ownerDocument.activeElement;
      if (active instanceof HTMLElement && host.contains(active)) focusedRef.current = active;
      if (host.parentNode === element) element.removeChild(host);
    };
  }, [host, focusedRef]);
  return <div ref={slot} className="contents" />;
}

/** The editor's frame while its code loads: the same toolbar line and slots, so nothing jumps. */
function EditorFallback(props: MarkdownEditorProps) {
  const variant = props.variant ?? "field";
  const text = (
    <div className={cn("relative", editorInputClass(props.size, variant))}>
      {!props.value && <span className="text-zinc-400">{props.placeholder}</span>}
    </div>
  );
  return (
    <div className={editorShellClass(variant)}>
      <div className={editorToolbarClass(variant)}>
        <span className="h-3.5 w-36 rounded bg-muted" />
        {props.toolbarEnd && <div className="ms-auto flex flex-wrap items-center gap-2.5 ps-2">{props.toolbarEnd}</div>}
      </div>
      {variant === "document" ? (
        <div className="min-w-0 px-5 pt-6 sm:px-12 sm:pt-7">
          <div className="mx-auto grid max-w-[720px] min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
            {props.header}
            {text}
          </div>
        </div>
      ) : (
        <>
          {props.header}
          {text}
        </>
      )}
    </div>
  );
}
