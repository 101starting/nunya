"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { SOCIAL } from "@/lib/config";
import { shorten } from "@/lib/format";

/** Contract address pill: click to copy. Shows "soon" until SOCIAL.contractAddress is set in lib/config.ts. */
/** `compact`: just "CA" + a copy icon, for narrow screens. */
export function ContractPill({ className = "inline-flex", compact = false }: { className?: string; compact?: boolean }) {
  const [copied, setCopied] = useState(false);
  const ca = SOCIAL.contractAddress;
  const base = `h-9 shrink-0 items-center gap-2 rounded-full border ${compact ? "gap-1.5 px-2.5" : "px-3.5"} font-mono text-[11px] uppercase tracking-[0.14em] ${className}`;
  if (!ca) {
    return (
      <span className={`${base} border-line text-smoke`} title="Contract address coming soon">
        <span className="text-lime">CA</span>
        <span aria-hidden className="h-3 w-px bg-line-strong" />
        soon
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(ca);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        } catch {}
      }}
      className={`${base} border-line-strong text-bone transition-colors hover:border-lime/50 hover:text-lime`}
      title={ca}
      aria-label={copied ? "Contract address copied" : `Copy contract address ${ca}`}
    >
      <span className="text-lime">CA</span>
      {!compact && <span aria-hidden className="h-3 w-px bg-line-strong" />}
      {!compact && <span className="normal-case tracking-normal">{copied ? "Copied" : shorten(ca, 4, 4)}</span>}
      {copied ? <Check className="h-3 w-3 text-lime" aria-hidden /> : <Copy className="h-3 w-3 text-fog" aria-hidden />}
    </button>
  );
}

const XLogo = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

/** X (Twitter) link. Inactive until SOCIAL.x is set in lib/config.ts. */
export function XLink({ className = "inline-flex" }: { className?: string }) {
  const base = `h-9 w-9 shrink-0 items-center justify-center rounded-full border ${className}`;
  if (!SOCIAL.x) {
    return (
      <span className={`${base} border-line text-smoke`} title="X link coming soon" role="img" aria-label="X (coming soon)">
        <XLogo />
      </span>
    );
  }
  return (
    <a href={SOCIAL.x} target="_blank" rel="noreferrer noopener" className={`${base} border-line-strong text-bone transition-colors hover:border-lime/50 hover:text-lime`} aria-label="NUNYA on X">
      <XLogo />
    </a>
  );
}
