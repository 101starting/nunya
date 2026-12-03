import type { ReactNode } from "react";

/** Small terminal-style annotation. */
export function Label({ children, className = "", dot = false }: { children: ReactNode; className?: string; dot?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.18em] text-smoke ${className}`}>
      {dot && <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-lime" aria-hidden />}
      {children}
    </span>
  );
}

export function SectionIndex({ n, title }: { n: string; title: string }) {
  return (
    <div className="flex items-center gap-4 font-mono text-[11px] uppercase tracking-[0.2em] text-smoke">
      <span className="text-lime">{n}</span>
      <span className="h-px w-10 bg-line-strong" aria-hidden />
      <span>{title}</span>
    </div>
  );
}
