import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { cn } from "../lib/cn";

const sizeClass = {
  sm: "text-sm",
  md: "text-[15px] leading-7",
} as const;

export type MarkdownViewProps = {
  markdown: string;
  /** sm: comments and descriptions, md: documents. */
  size?: keyof typeof sizeClass;
};

/**
 * Renders Markdown (with GitHub tables, task lists and strikethrough) as read-only text.
 * Raw HTML in the source is not rendered.
 */
export function MarkdownView({ markdown, size = "sm" }: MarkdownViewProps) {
  return (
    <div
      className={cn(
        "min-w-0 break-words text-zinc-800",
        "[&>*+*]:mt-3 [&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:tracking-tight [&_h2]:mt-6 [&_h2]:border-b [&_h2]:border-zinc-200 [&_h2]:pb-1 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-5 [&_h3]:font-semibold",
        "[&_a]:font-medium [&_a]:text-zinc-950 [&_a]:underline [&_a]:underline-offset-2",
        "[&_ul]:list-disc [&_ul]:ps-6 [&_ol]:list-decimal [&_ol]:ps-6 [&_li+li]:mt-1 [&_li>input]:me-1.5",
        "[&_blockquote]:border-s-4 [&_blockquote]:border-zinc-200 [&_blockquote]:ps-4 [&_blockquote]:text-zinc-600",
        "[&_code]:rounded [&_code]:bg-zinc-100 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.9em]",
        "[&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-zinc-950 [&_pre]:p-4 [&_pre]:text-zinc-100 [&_pre_code]:bg-transparent [&_pre_code]:p-0",
        "[&_img]:max-h-[28rem] [&_img]:rounded-lg [&_img]:border [&_img]:border-zinc-200 [&_video]:max-h-[28rem] [&_video]:rounded-lg",
        "[&_table]:block [&_table]:overflow-x-auto [&_table]:text-sm [&_td]:border [&_td]:border-zinc-200 [&_td]:px-3 [&_td]:py-1.5 [&_th]:border [&_th]:border-zinc-200 [&_th]:bg-zinc-50 [&_th]:px-3 [&_th]:py-1.5 [&_th]:text-start",
        "[&_hr]:border-zinc-200",
        sizeClass[size],
      )}
    >
      <Markdown remarkPlugins={[remarkGfm]}>{markdown}</Markdown>
    </div>
  );
}
