export type ProgressBarProps = {
  value: number;
};

export function ProgressBar(props: ProgressBarProps) {
  const value = Math.max(0, Math.min(100, props.value));
  return (
    <div className="grid w-full max-w-28 min-w-16 gap-1.5">
      <span className="text-xs text-zinc-500 tabular-nums">{value}%</span>
      <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100">
        <div
          className="h-full rounded-full bg-linear-to-r from-brand-400 to-brand-600 transition-[width]"
          style={{ width: `${value}%` }}
        />
      </div>
    </div>
  );
}
