"use client";

import { AnimatePresence, motion } from "motion/react";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { useWallet } from "@/components/providers/WalletProvider";
import type { LensState } from "./SendFlow";
import { MODES, DEPOSIT_REVEALS, type Field, type Visibility } from "@/lib/privacy/modes";
import { formatUnits, shorten } from "@/lib/format";
import { NETWORK_LABEL } from "@/lib/config";
import { EASE_OUT } from "@/lib/motion";

/**
 * "What the chain sees": a live, explorer-style readout of the transaction the
 * user is composing, redacted according to the selected mode's real
 * visibility rules.
 */
export function PrivacyLens({ lens }: { lens: LensState }) {
  const p = usePrivacy();
  const wallet = useWallet();

  const reveals: Record<Field, Visibility> =
    lens.mode === "deposit"
      ? DEPOSIT_REVEALS
      : lens.mode === "receive"
        ? { asset: "hidden", amount: "hidden", sender: "public", recipient: "public" }
        : MODES.find((m) => m.id === lens.mode)!.reveals;

  const title =
    lens.mode === "deposit" ? "Deposit" : lens.mode === "receive" ? "Incoming confidential transfer" : lens.mode === "withdraw" ? "Withdrawal" : lens.mode === "anonymous" ? "Anonymous transfer" : "Confidential transfer";
  const calm = reveals.amount === "hidden";

  const rows: { k: string; field: Field; v: string }[] = [
    { k: "from", field: "sender", v: lens.mode === "receive" ? "sender's address" : lens.sender ? shorten(lens.sender, 6, 6) : "your address" },
    { k: "to", field: "recipient", v: lens.mode === "deposit" ? "privacy pool (ring1Ga…NW)" : lens.recipient ? shorten(lens.recipient, 6, 6) : lens.mode === "receive" ? "you" : "recipient" },
    { k: "asset", field: "asset", v: lens.symbol || "SOL" },
    { k: "amount", field: "amount", v: lens.mode === "receive" ? "—" : lens.amount },
  ];

  return (
    <div className="flex h-full flex-col gap-6">
      {/* Balances */}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line">
        <div className="bg-ink-2 p-4">
          <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-smoke">Public SOL</div>
          <div className="mt-1.5 text-xl font-semibold tracking-[-0.03em] tabular">{wallet.address && p.publicSol !== null ? formatUnits(p.publicSol, 9, 4) : "—"}</div>
          <div className="mt-1 font-mono text-[10.5px] text-ash">visible to everyone</div>
        </div>
        <div className="bg-ink-2 p-4">
          <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-smoke">Private</div>
          {p.status === "ready" ? (
            <div className="mt-1.5 space-y-0.5">
              {p.balances.map((b) => (
                <div key={b.mint} className="flex items-baseline gap-1.5">
                  <span className="text-xl font-semibold tracking-[-0.03em] tabular">{formatUnits(b.amount, b.decimals, 4)}</span>
                  <span className="font-mono text-[11px] text-smoke">{b.symbol}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-2 h-5 w-24 rounded-sm redacted" aria-label="Locked" />
          )}
          <div className="mt-1 font-mono text-[10.5px] text-ash">{p.status === "ready" ? "decrypted in this tab" : "locked"}</div>
        </div>
      </div>

      {/* Ledger readout */}
      <div className="relative flex-1 overflow-hidden rounded-2xl border border-line bg-[#060706]">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">What the chain sees</span>
          <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-ash">{NETWORK_LABEL}</span>
        </div>
        <FlowGlyph calm={calm} mode={lens.mode} />
        <div className="px-4 pb-5">
          <AnimatePresence mode="wait">
            <motion.div key={title} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="mb-3 font-mono text-[12px] text-fog">
              <span className="text-lime">›</span> {title}
            </motion.div>
          </AnimatePresence>
          <dl className="space-y-2 font-mono text-[12.5px]">
            {rows.map((r) => {
              const hidden = reveals[r.field] === "hidden";
              return (
                <div key={r.k} className="grid grid-cols-[64px_1fr] items-center gap-3">
                  <dt className="text-ash">{r.k}</dt>
                  <dd className="relative h-5 overflow-hidden">
                    <AnimatePresence mode="wait" initial={false}>
                      {hidden ? (
                        <motion.span
                          key="h"
                          className="absolute inset-y-[3px] left-0 block rounded-[2px] redacted"
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.min(40 + r.v.length * 7, 170)}px` }}
                          exit={{ width: 0 }}
                          transition={{ duration: 0.45, ease: EASE_OUT }}
                          aria-label="encrypted"
                        />
                      ) : (
                        <motion.span key="v" className="absolute left-0 top-0 whitespace-nowrap text-bone" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
                          {r.v}
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </dd>
                </div>
              );
            })}
          </dl>
          <p className="mt-5 text-[12px] leading-relaxed text-smoke">
            {lens.mode === "deposit"
              ? "A deposit looks like any public transfer into the pool. The resulting balance is encrypted."
              : lens.mode === "withdraw"
                ? "A withdrawal pays out in the clear. Only the private balance left behind stays encrypted."
                : lens.mode === "receive"
                  ? "Default Ring: who sent and who received stays visible. What and how much doesn't."
                  : "Default Ring: asset and amount are encrypted. Sender and recipient addresses are visible. Not invisible — just not anyone's business."}
          </p>
        </div>
      </div>
    </div>
  );
}

/** Tiny topology: sender → pool → recipient. Noisy when public, calm when encrypted. */
function FlowGlyph({ calm, mode }: { calm: boolean; mode: LensState["mode"] }) {
  const stroke = calm ? "#c6ff4a" : "#a3a8a0";
  return (
    <svg viewBox="0 0 320 96" className="h-24 w-full" aria-hidden>
      <defs>
        <radialGradient id="poolGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#c6ff4a" stopOpacity={calm ? 0.35 : 0.08} />
          <stop offset="100%" stopColor="#c6ff4a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="160" cy="48" r="40" fill="url(#poolGlow)" />
      <path d="M40 48 C 90 48, 110 48, 140 48" stroke={mode === "receive" ? "#3a3d39" : stroke} strokeOpacity={0.5} strokeWidth="1" fill="none" strokeDasharray="3 4" />
      <path d="M180 48 C 210 48, 230 48, 280 48" stroke={mode === "deposit" ? "#3a3d39" : stroke} strokeOpacity={0.5} strokeWidth="1" fill="none" strokeDasharray="3 4" />
      <circle cx="40" cy="48" r="6" fill="#0b0d0c" stroke="#ecefe8" strokeOpacity="0.6" />
      <circle cx="280" cy="48" r="6" fill="#0b0d0c" stroke="#ecefe8" strokeOpacity="0.6" />
      <circle cx="160" cy="48" r="18" fill="#050605" stroke="#ffffff" strokeOpacity="0.12" />
      <ellipse cx="160" cy="48" rx="27" ry="8" fill="none" stroke="#c6ff4a" strokeWidth="1.2" transform="rotate(-20 160 48)" />
      <motion.circle
        r="3.2"
        fill={calm ? "#c6ff4a" : "#ecefe8"}
        initial={false}
        animate={{ cx: [40, 160, 280], cy: [48, 48, 48], opacity: [0, 1, calm ? 0.9 : 1, 0] }}
        transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut", times: [0, 0.5, 1] }}
      />
      {!calm &&
        [0, 1, 2, 3].map((i) => (
          <motion.circle
            key={i}
            r="1.5"
            fill="#a3a8a0"
            initial={false}
            animate={{ cx: [40 + i * 70, 60 + i * 60], cy: [20 + i * 18, 70 - i * 10], opacity: [0, 0.7, 0] }}
            transition={{ duration: 1.6 + i * 0.3, repeat: Infinity, ease: "easeInOut", delay: i * 0.2 }}
          />
        ))}
    </svg>
  );
}
