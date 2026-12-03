"use client";

import { motion } from "motion/react";
import { EyeOff, Eye, Loader2 } from "lucide-react";
import { TokenGlyph } from "@/components/app/inputs";
import { LogoMark } from "@/components/ui/Logo";
import { shorten } from "@/lib/format";
import { NETWORK_LABEL } from "@/lib/config";
import type { AssetInfo } from "@/lib/assets";

export type RegistryState = "checking" | "registered" | "unregistered" | "unknown";

/** The payment request, rendered like a quiet invoice. Used for the link preview and on /pay. */
export function PayCard({
  to,
  asset,
  amount,
  label,
  note,
  refId,
  registry,
  children,
}: {
  to: string;
  asset: AssetInfo;
  amount?: string;
  label?: string;
  note?: string;
  refId?: string;
  registry: RegistryState;
  children?: React.ReactNode;
}) {
  const confidential = registry === "registered";
  return (
    <motion.article
      layout
      className="relative overflow-hidden rounded-[28px] border border-line-strong bg-[#080908] shadow-[0_40px_100px_-40px_rgba(0,0,0,.9),inset_0_1px_0_rgba(255,255,255,.05)]"
      aria-label="Payment request"
    >
      <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(198,255,74,.16),transparent_65%)]" aria-hidden />
      <LogoMark className="pointer-events-none absolute -bottom-6 -right-4 h-40 w-40 opacity-[0.05]" />

      <div className="relative flex items-center justify-between border-b border-line px-6 py-4">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-smoke">Payment request{refId ? ` · #${refId}` : ""}</span>
        <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ash">{NETWORK_LABEL}</span>
      </div>

      <div className="relative px-6 pb-6 pt-7">
        <div className="text-[15px] text-fog">
          {label ? (
            <>
              <span className="text-bone">{label}</span> is asking for
            </>
          ) : (
            "You're asked to pay"
          )}
        </div>
        <div className="mt-3 flex items-end gap-3">
          <TokenGlyph symbol={asset.symbol} />
          <motion.div key={amount ?? "open"} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex min-w-0 items-baseline gap-2">
            <span className="truncate text-[clamp(2.4rem,6vw,3.6rem)] font-semibold leading-none tracking-[-0.05em] tabular">{amount || "Any amount"}</span>
            {amount && <span className="font-mono text-sm text-smoke">{asset.symbol}</span>}
          </motion.div>
        </div>
        {note && <p className="mt-5 max-w-md border-l-2 border-lime/50 pl-3 text-[14px] leading-relaxed text-fog">{note}</p>}

        <dl className="mt-6 grid gap-3 border-t border-line pt-5 text-sm">
          <div className="flex items-center justify-between gap-4">
            <dt className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Pay to</dt>
            <dd className="font-mono text-[13px] text-bone" title={to || undefined}>
              {to ? shorten(to, 6, 6) : <span className="text-ash">add an address</span>}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Asset</dt>
            <dd className="text-bone">{asset.name}</dd>
          </div>
        </dl>
        {children}
      </div>

      <div
        className={`relative flex items-center gap-2.5 border-t px-6 py-3.5 text-[13px] ${
          confidential ? "border-lime/20 bg-lime/[0.06] text-lime" : registry === "unregistered" ? "border-amber/20 bg-amber/[0.05] text-amber" : "border-line text-smoke"
        }`}
      >
        {registry === "checking" ? <Loader2 className="h-4 w-4 animate-spin" /> : confidential ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        {registry === "checking"
          ? "Checking how this recipient can be paid…"
          : confidential
            ? "Confidential: asset and amount are encrypted onchain."
            : registry === "unregistered"
              ? "Public payment: this recipient has no private wallet yet."
              : "Privacy mode is decided when the payer connects."}
      </div>
    </motion.article>
  );
}
