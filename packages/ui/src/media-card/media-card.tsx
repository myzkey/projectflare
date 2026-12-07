import type { ReactNode } from "react";

export type MediaCardProps = {
  src: string;
  kind: "image" | "video";
  title: string;
  meta?: string;
  actions?: ReactNode;
};

export function MediaCard({ src, kind, title, meta, actions }: MediaCardProps) {
  return (
    <article className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5 rounded-lg border border-zinc-200 bg-white p-2 shadow-xs">
      <a href={src} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-md bg-zinc-100">
        {kind === "video" ? (
          <video src={src} controls preload="metadata" className="aspect-4/3 w-full object-cover">
            <track kind="captions" />
          </video>
        ) : (
          <img src={src} alt={title} className="aspect-4/3 w-full object-cover" />
        )}
      </a>
      <strong className="truncate text-[13px] font-medium">{title}</strong>
      {meta && <small className="text-xs text-zinc-500">{meta}</small>}
      {actions && <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">{actions}</div>}
    </article>
  );
}
