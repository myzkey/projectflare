import { type ReactNode, useId } from "react";

export type CodeBlockProps = {
  label: string;
  children: ReactNode;
};

/** Monospace output, exposed as a region named by its label. */
export function CodeBlock({ label, children }: CodeBlockProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-1.5">
      <small id={id} className="text-xs font-medium text-zinc-500">
        {label}
      </small>
      <pre className="max-h-[420px] min-h-[200px] overflow-auto rounded-lg bg-zinc-900 px-3.5 py-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-zinc-200">
        {children}
      </pre>
    </section>
  );
}
