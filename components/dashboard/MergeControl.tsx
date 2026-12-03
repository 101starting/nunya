"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Check, Combine, Loader2 } from "lucide-react";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { useTxRunner, STAGES } from "@/components/app/useTxRunner";
import { MERGE_BATCH, type AssetBalance } from "@/lib/privacy/engine";
import { explorerTx } from "@/lib/config";
import { EASE_OUT } from "@/lib/motion";

/**
 * Shows how many notes hold a balance and merges them on request.
 * Merging changes nothing about the amount; it lets large sends fit in one proof.
 */
export function MergeControl({ balance }: { balance: AssetBalance }) {
  const p = usePrivacy();
  const { state, run, reset } = useTxRunner();
  const [confirming, setConfirming] = useState(false);
  const live = p.status === "ready" && p.heliusConfigured === true;
  const n = balance.notes;
  if (n === 0) return null;

  const batch = Math.min(n, MERGE_BATCH);
  const label = state.kind === "running" ? `${STAGES.find((s) => s.id === state.stage)?.label ?? "Working"}…` : null;

  return (
    <div className="mt-4 border-t border-line pt-3">
      <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-smoke">
        <span>
          {n} note{n === 1 ? "" : "s"}
        </span>
        {n > 1 && state.kind === "idle" && !confirming && (
          <button onClick={() => setConfirming(true)} disabled={!live} className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-1 uppercase tracking-[0.12em] text-fog transition-colors hover:border-lime/40 hover:text-lime disabled:opacity-40">
            <Combine className="h-3 w-3" /> Merge
          </button>
        )}
      </div>
      <AnimatePresence initial={false}>
        {confirming && state.kind === "idle" && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE_OUT }} className="overflow-hidden">
            <p className="mt-3 text-[12.5px] leading-relaxed text-fog">
              Combine {batch} of your smallest {balance.symbol} notes into one{n > MERGE_BATCH ? ` (run again for the rest)` : ""}. Your balance stays the same; big sends fit in one transaction afterwards. Costs a network fee. The chain sees a merge, not the amount.{p.registered === false ? " Register on Receive first." : " The very first merge also asks for a one-time setup signature."}
            </p>
            <div className="mt-3 flex gap-2">
              <button
                onClick={() => {
                  setConfirming(false);
                  run((s) => p.merge({ mint: balance.mint }, s));
                }}
                className="rounded-full bg-lime px-3.5 py-1.5 text-[12.5px] font-medium text-ink hover:bg-[#d4ff6e]"
              >
                Merge & sign
              </button>
              <button onClick={() => setConfirming(false)} className="rounded-full border border-line px-3.5 py-1.5 text-[12.5px] text-fog hover:text-bone">
                Cancel
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <div aria-live="polite">
        {state.kind === "running" && (
          <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-fog">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-lime" /> {label}
          </p>
        )}
        {state.kind === "success" && (
          <p className="mt-2 flex items-center gap-1.5 text-[12.5px] text-lime">
            <Check className="h-3.5 w-3.5" /> Merged.
            <a href={explorerTx(state.result.signature)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-0.5 text-fog hover:text-bone">
              view <ArrowUpRight className="h-3 w-3" />
            </a>
            <button onClick={reset} className="ml-auto text-smoke hover:text-bone">
              ok
            </button>
          </p>
        )}
        {state.kind === "failure" && (
          <p className="mt-2 text-[12.5px] text-danger" role="alert">
            {state.message}{" "}
            <button onClick={reset} className="text-fog underline underline-offset-2 hover:text-bone">
              dismiss
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
