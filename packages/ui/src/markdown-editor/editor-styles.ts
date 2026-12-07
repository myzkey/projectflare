export const editorShellClass =
  "relative grid min-w-0 overflow-hidden rounded-md border border-zinc-300 bg-white shadow-xs transition focus-within:border-brand-500 focus-within:ring-3 focus-within:ring-brand-500/15";

export const editorToolbarClass =
  "flex min-h-9 items-center gap-0.5 overflow-x-auto border-b border-zinc-200 bg-zinc-50 px-1 py-0.5 [scrollbar-width:none]";

export type EditorSize = "sm" | "md" | "lg";

const inputSizeClass: Record<EditorSize, string> = {
  sm: "min-h-11 max-h-32 overflow-auto px-3 py-2 leading-relaxed outline-none",
  md: "min-h-20 max-h-44 overflow-auto px-3 py-2 leading-relaxed outline-none",
  lg: "min-h-80 px-3 py-2.5 leading-relaxed outline-none",
};

export function editorInputClass(size: EditorSize = "lg") {
  return inputSizeClass[size];
}
