import { Loader2 } from "lucide-react";

export function LoadingScreen({ label }: { label: string }) {
  return (
    <main className="grid min-h-screen place-content-center justify-items-center gap-3 text-brand-600">
      <Loader2 className="size-7 animate-spin" />
      <span className="text-sm text-zinc-500">{label}</span>
    </main>
  );
}
