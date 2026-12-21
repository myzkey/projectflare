import { cn } from "../lib/cn";

export type SwitchProps = {
  /** Accessible name; shown next to the switch unless hideLabel is set. */
  label: string;
  checked: boolean;
  onChange(checked: boolean): void;
  disabled?: boolean;
  hideLabel?: boolean;
};

/** An on/off toggle that takes effect at once, e.g. enabling a rule. */
export function Switch({ label, checked, onChange, disabled = false, hideLabel = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={hideLabel ? label : undefined}
      title={hideLabel ? label : undefined}
      disabled={disabled}
      className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full text-xs text-zinc-600 outline-none focus-visible:ring-3 focus-visible:ring-brand-500/25 disabled:cursor-not-allowed disabled:opacity-50"
      onClick={() => onChange(!checked)}
    >
      <span
        className={cn(
          "relative inline-flex h-5 w-9 items-center rounded-full transition",
          checked ? "bg-brand-600" : "bg-zinc-300",
        )}
      >
        <span
          className={cn(
            "absolute size-4 rounded-full bg-white shadow-sm transition-[inset-inline-start]",
            checked ? "start-[18px]" : "start-0.5",
          )}
        />
      </span>
      {!hideLabel && label}
    </button>
  );
}
