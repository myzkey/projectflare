import { Suspense } from "react";
import { cn } from "../lib/cn";
import { lazyComponent } from "../lib/lazy-component";
import type { MarkdownViewProps } from "./markdown-view";

// The Markdown parser (react-markdown, remark-gfm) is a large part of the app: it loads with the first text shown.
const { Component: MarkdownView, preload: preloadView } = lazyComponent(() =>
  import("./markdown-view").then((module) => module.MarkdownView),
);

/** Starts loading the renderer's code now (tests load it ahead, so no test waits for it). */
export function preloadMarkdownView(): Promise<unknown> {
  return preloadView();
}

const fallbackClass = {
  sm: "text-base text-fg",
  md: "text-md leading-[1.85] text-zinc-800 max-md:text-lg max-md:leading-[1.8]",
} as const;

/** Rendered Markdown; until the renderer has loaded, the text as it was written, so nothing is missing. */
export function LazyMarkdownView(props: MarkdownViewProps) {
  return (
    <Suspense
      fallback={
        <div className={cn("min-w-0 break-words whitespace-pre-wrap", fallbackClass[props.size ?? "sm"])}>
          {props.markdown}
        </div>
      }
    >
      <MarkdownView {...props} />
    </Suspense>
  );
}
