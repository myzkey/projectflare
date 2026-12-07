import { cn } from "../lib/cn";

const palette = [
  "bg-zinc-900 text-white",
  "bg-zinc-200 text-zinc-800",
  "bg-zinc-700 text-white",
  "bg-zinc-100 text-zinc-700 ring-1 ring-zinc-300 ring-inset",
  "bg-zinc-500 text-white",
];

const sizeClass = {
  sm: "size-5 rounded text-[10px]",
  md: "size-9 rounded-lg text-sm",
  lg: "size-12 rounded-xl text-lg",
} as const;

export type AvatarProps = {
  /** The color and initial are derived from this name. */
  name: string;
  size?: keyof typeof sizeClass;
};

export function Avatar({ name, size = "md" }: AvatarProps) {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  const initial = [...name.trim()][0]?.toUpperCase() ?? "?";
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center font-semibold",
        sizeClass[size],
        palette[hash % palette.length],
      )}
    >
      {initial}
    </span>
  );
}
