import { type ReactNode, useId } from "react";

/** A page with one centered card and no navigation, e.g. accepting an invitation or waiting for one. */
export function FocusScreen({ brand, title, children }: { brand?: ReactNode; title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <main className="grid min-h-screen place-items-center bg-zinc-50 px-4 py-10">
      <section
        aria-labelledby={titleId}
        className="grid w-full max-w-md gap-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8"
      >
        {brand}
        <h1 id={titleId} className="text-xl font-semibold tracking-tight text-zinc-950">
          {title}
        </h1>
        <div className="grid gap-4 text-sm text-zinc-600">{children}</div>
      </section>
    </main>
  );
}
