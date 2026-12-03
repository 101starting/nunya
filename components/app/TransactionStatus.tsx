"use client";

import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, RotateCcw, X } from "lucide-react";
import type { RunState } from "./useTxRunner";
import { STAGES } from "./useTxRunner";
import type { TxStage } from "@/lib/privacy/engine";
import { CopyButton } from "@/components/ui/CopyButton";
import { Button } from "@/components/ui/Button";
import { explorerTx, NETWORK_LABEL } from "@/lib/config";
import { shorten } from "@/lib/format";
import { EASE_OUT } from "@/lib/motion";

export function TransactionStatus({
  state,
  stages,
  onReset,
  onRetry,
  successTitle = "Sent. Quietly.",
  successBody,
  resetLabel = "Send another",
  successExtra,
}: {
  state: Exclude<RunState, { kind: "idle" }>;
  stages: TxStage[];
  onReset: () => void;
  onRetry?: () => void;
  successTitle?: string;
  successBody?: string;
  resetLabel?: string;
  successExtra?: React.ReactNode;
}) {
  const list = STAGES.filter((s) => stages.includes(s.id));
  const activeIdx = state.kind === "running" ? list.findIndex((s) => s.id === state.stage) : -1;

  return (
    <div className="relative" aria-live="polite">
      <AnimatePresence mode="wait">
        {state.kind === "running" && (
          <motion.div key="run" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.45, ease: EASE_OUT }}>
            <div className="flex items-center gap-4">
              <Spinner />
              <div>
                <div className="text-xl font-semibold tracking-[-0.03em]">{list[activeIdx]?.label ?? "Working"}…</div>
                <div className="text-sm text-fog">{list[activeIdx]?.hint}</div>
              </div>
            </div>
            <ol className="mt-8 space-y-0">
              {list.map((s, i) => {
                const done = i < activeIdx;
                const current = i === activeIdx;
                return (
                  <li key={s.id} className="relative flex items-center gap-4 py-2.5">
                    {i < list.length - 1 && <span className="absolute left-[5px] top-[26px] h-[calc(100%-14px)] w-px bg-line" aria-hidden />}
                    {i < list.length - 1 && (
                      <motion.span
                        className="absolute left-[5px] top-[26px] h-[calc(100%-14px)] w-px origin-top bg-lime"
                        initial={false}
                        animate={{ scaleY: done ? 1 : 0 }}
                        transition={{ duration: 0.5, ease: EASE_OUT }}
                        aria-hidden
                      />
                    )}
                    <span className={`relative h-[11px] w-[11px] rounded-full border transition-colors duration-500 ${done ? "border-lime bg-lime" : current ? "border-lime" : "border-ash"}`}>
                      {current && <span className="absolute inset-[-5px] animate-ping rounded-full border border-lime/50" />}
                    </span>
                    <span className={`font-mono text-[12px] uppercase tracking-[0.14em] transition-colors ${done ? "text-fog" : current ? "text-bone" : "text-ash"}`}>{s.label}</span>
                  </li>
                );
              })}
            </ol>
            {state.stage === "awaiting-signature" && (
              <p className="mt-6 rounded-xl border border-line bg-white/[0.02] px-4 py-3 text-sm text-fog">
                Check your wallet. Confirm the network shows <span className="text-bone">{NETWORK_LABEL}</span> before approving.
              </p>
            )}
          </motion.div>
        )}

        {state.kind === "success" && (
          <motion.div key="ok" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative">
            <SuccessOrb />
            <motion.h3 className="mt-6 text-center text-3xl font-semibold tracking-[-0.04em]" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.7, ease: EASE_OUT }}>
              {successTitle}
            </motion.h3>
            {successBody && (
              <motion.p className="mx-auto mt-2 max-w-sm text-center text-sm text-fog" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }}>
                {successBody}
              </motion.p>
            )}
            <motion.div className="mt-7 rounded-2xl border border-line bg-white/[0.02] p-4" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55, duration: 0.6, ease: EASE_OUT }}>
              <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Signature</div>
              <div className="mt-1.5 break-all font-mono text-[13px] text-bone">{state.result.signature}</div>
              <div className="mt-1 font-mono text-[11px] text-smoke">slot {state.result.slot.toString()} · {NETWORK_LABEL}</div>
              <div className="mt-4 flex flex-wrap gap-2">
                <CopyButton value={state.result.signature} label="Copy signature" />
                <a href={explorerTx(state.result.signature)} target="_blank" rel="noreferrer noopener" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] text-fog transition-colors hover:border-line-strong hover:text-bone">
                  Explorer <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </div>
            </motion.div>
            {successExtra && <div className="mt-6">{successExtra}</div>}
            <div className="mt-6 flex justify-center">
              <Button variant="quiet" onClick={onReset}>
                {resetLabel}
              </Button>
            </div>
          </motion.div>
        )}

        {state.kind === "failure" && (
          <motion.div key="fail" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.45, ease: EASE_OUT }}>
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-danger/40 bg-danger/10 text-danger">
              <X className="h-5 w-5" />
            </div>
            <h3 className="mt-5 text-2xl font-semibold tracking-[-0.03em]">That didn&apos;t go through.</h3>
            <p role="alert" className="mt-2 text-[15px] leading-relaxed text-fog">
              {state.message}
            </p>
            <div className="mt-7 flex flex-wrap gap-2">
              {state.retryable && onRetry && (
                <Button onClick={onRetry}>
                  <RotateCcw className="h-4 w-4" /> Try again
                </Button>
              )}
              <Button variant="quiet" onClick={onReset}>
                Back to edit
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Spinner() {
  return (
    <span className="relative h-10 w-10" aria-hidden>
      <span className="absolute inset-0 rounded-full border border-line-strong" />
      <motion.span
        className="absolute inset-0 rounded-full border-[1.5px] border-transparent border-t-lime"
        animate={{ rotate: 360 }}
        transition={{ duration: 1.1, repeat: Infinity, ease: "linear" }}
      />
      <span className="absolute inset-[14px] rounded-full bg-lime/80" />
    </span>
  );
}

function SuccessOrb() {
  return (
    <div className="relative mx-auto h-32 w-32" aria-hidden>
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="absolute inset-0 rounded-full border border-lime/40"
          initial={{ scale: 0.4, opacity: 0.9 }}
          animate={{ scale: 1.9 + i * 0.35, opacity: 0 }}
          transition={{ duration: 1.8, delay: i * 0.18, ease: EASE_OUT }}
        />
      ))}
      <motion.span
        className="absolute inset-4 rounded-full bg-[radial-gradient(circle_at_35%_30%,#2b3326,#050605_60%)] shadow-[0_0_60px_-10px_rgba(198,255,74,.6),inset_0_0_0_1px_rgba(198,255,74,.35)]"
        initial={{ scale: 0.3, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ type: "spring", stiffness: 220, damping: 18 }}
      />
      <svg viewBox="0 0 48 48" className="absolute inset-[38%] h-[24%] w-[24%] overflow-visible">
        <motion.path
          d="M10 25 L20 34 L38 14"
          fill="none"
          stroke="#c6ff4a"
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ delay: 0.3, duration: 0.6, ease: EASE_OUT }}
        />
      </svg>
    </div>
  );
}

export function SignatureLine({ signature }: { signature: string }) {
  return <span className="font-mono">{shorten(signature, 8, 8)}</span>;
}
