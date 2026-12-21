import { cn } from "../lib/cn";

export type DiffViewLine = { kind: "same" | "added" | "removed"; text: string };

const marks = { same: " ", added: "+", removed: "-" } as const;
const tones = {
  same: "text-zinc-600",
  added: "bg-emerald-50 text-emerald-900",
  removed: "bg-rose-50 text-rose-900 line-through decoration-rose-300",
} as const;

/** A line diff: unchanged lines plain, added lines green, removed lines red and struck through. */
export function DiffView({ lines, label }: { lines: DiffViewLine[]; label: string }) {
  return (
    <pre
      aria-label={label}
      className="max-h-[50vh] overflow-auto rounded-lg border border-zinc-200 bg-white py-2 font-mono text-xs leading-relaxed"
    >
      {lines.map((line, index) => (
        <div key={index} className={cn("px-3 whitespace-pre-wrap", tones[line.kind])} data-diff={line.kind}>
          <span aria-hidden="true" className="me-2 select-none text-zinc-400">
            {marks[line.kind]}
          </span>
          {line.text || " "}
        </div>
      ))}
    </pre>
  );
}
