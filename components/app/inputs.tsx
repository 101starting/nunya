"use client";

import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, ClipboardPaste, Loader2, X } from "lucide-react";
import type { AssetBalance } from "@/lib/privacy/engine";
import { formatUnits, isSolanaAddress, sanitizeAmountInput, shorten } from "@/lib/format";
import { EASE_OUT } from "@/lib/motion";

/* ───────────────────────── Token selector ───────────────────────── */

export function TokenSelector({
  assets,
  value,
  onChange,
  balanceLabel = "private",
}: {
  assets: Pick<AssetBalance, "mint" | "symbol" | "decimals" | "amount">[];
  value: string;
  onChange: (mint: string) => void;
  balanceLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = assets.find((a) => a.mint === value) ?? assets[0];
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", key);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => assets.length > 1 && setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        className="flex h-11 items-center gap-2.5 rounded-full border border-line-strong bg-white/[0.03] pl-1.5 pr-3 transition-colors hover:border-bone/30"
      >
        <TokenGlyph symbol={current?.symbol ?? "SOL"} />
        <span className="text-[15px] font-medium">{current?.symbol ?? "SOL"}</span>
        {assets.length > 1 && <ChevronDown className={`h-4 w-4 text-smoke transition-transform ${open ? "rotate-180" : ""}`} />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            id={listId}
            role="listbox"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="surface absolute left-0 top-13 z-30 w-64 rounded-2xl p-1.5"
          >
            {assets.map((a) => (
              <li key={a.mint}>
                <button
                  type="button"
                  role="option"
                  aria-selected={a.mint === value}
                  onClick={() => {
                    onChange(a.mint);
                    setOpen(false);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-white/[0.05]"
                >
                  <TokenGlyph symbol={a.symbol} />
                  <span className="flex-1">
                    <span className="block text-sm font-medium">{a.symbol}</span>
                    <span className="block font-mono text-[11px] text-smoke">{shorten(a.mint)}</span>
                  </span>
                  <span className="text-right font-mono text-[12px] text-fog tabular">
                    {formatUnits(a.amount, a.decimals, 4)}
                    <span className="block text-[10px] uppercase tracking-wider text-ash">{balanceLabel}</span>
                  </span>
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

export function TokenGlyph({ symbol }: { symbol: string }) {
  const isSol = symbol === "SOL";
  return (
    <span
      className={`flex h-8 w-8 items-center justify-center rounded-full font-mono text-[10px] font-semibold ${
        isSol ? "bg-[conic-gradient(from_210deg,#c6ff4a,#2c5a43,#0b0d0c,#c6ff4a)] text-ink" : "border border-line-strong bg-ink-3 text-fog"
      }`}
      aria-hidden
    >
      {isSol ? <span className="flex h-[26px] w-[26px] items-center justify-center rounded-full bg-ink text-lime">◎</span> : symbol.slice(0, 3)}
    </span>
  );
}

/* ───────────────────────── Amount ───────────────────────── */

export function AmountInput({
  value,
  onChange,
  decimals,
  symbol,
  max,
  maxLabel,
  error,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  decimals: number;
  symbol: string;
  max: bigint | null;
  maxLabel: string;
  error?: string | null;
  id?: string;
}) {
  return (
    <div>
      <div className="flex items-end gap-3 border-b border-line pb-2 transition-colors duration-300 focus-within:border-lime/60">
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          placeholder="0"
          value={value}
          aria-invalid={Boolean(error)}
          aria-describedby={id ? `${id}-hint` : undefined}
          onChange={(e) => onChange(sanitizeAmountInput(e.target.value, decimals))}
          className="w-full min-w-0 bg-transparent text-[clamp(2.6rem,6vw,4rem)] font-semibold leading-none tracking-[-0.05em] text-bone placeholder:text-ash focus:outline-none focus-visible:outline-none tabular"
        />
        <span className="pb-2 font-mono text-sm text-smoke">{symbol}</span>
      </div>
      <div id={id ? `${id}-hint` : undefined} className="mt-3 flex items-center justify-between font-mono text-[12px]">
        <span className={error ? "text-danger" : "text-smoke"}>
          {error ?? (!maxLabel ? null : (
            <>
              {maxLabel}: <span className="text-fog tabular">{max === null ? "—" : formatUnits(max, decimals, 6)}</span>
            </>
          ))}
        </span>
        {max !== null && max > 0n && (
          <button type="button" onClick={() => onChange(formatUnits(max, decimals, decimals).replace(/,/g, ""))} className="rounded-full border border-line px-2.5 py-1 text-[11px] uppercase tracking-[0.14em] text-fog transition-colors hover:border-lime/50 hover:text-lime">
            Max
          </button>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────── Recipient ───────────────────────── */

export type RecipientCheck = "idle" | "invalid" | "checking" | "registered" | "unregistered" | "unknown" | "self";

export function RecipientInput({
  value,
  onChange,
  check,
  recents,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  check: RecipientCheck;
  recents: string[];
  id?: string;
}) {
  const [focused, setFocused] = useState(false);
  const status: Record<RecipientCheck, { text: string; tone: string } | null> = {
    idle: null,
    invalid: { text: "Not a valid Solana address", tone: "text-danger" },
    checking: { text: "Looking up the private registry…", tone: "text-smoke" },
    registered: { text: "Private wallet found — confidential transfer available", tone: "text-lime" },
    unregistered: { text: "No private wallet — only a public withdrawal can reach this address", tone: "text-amber" },
    unknown: { text: "Valid address · registry lookup unavailable here", tone: "text-smoke" },
    self: { text: "That's you. Sending to yourself reveals nothing new, but also does nothing.", tone: "text-amber" },
  };
  const s = status[check];

  return (
    <div>
      <div
        className={`flex items-center gap-2 rounded-2xl border bg-white/[0.02] px-4 py-3 transition-colors duration-300 ${
          check === "invalid" ? "border-danger/50" : focused ? "border-lime/50 shadow-[0_0_0_4px_rgba(198,255,74,.06)]" : "border-line hover:border-line-strong"
        }`}
      >
        <input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value.trim())}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 120)}
          placeholder="Solana address"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={check === "invalid"}
          aria-describedby={id ? `${id}-status` : undefined}
          className="min-w-0 flex-1 bg-transparent font-mono text-[14px] text-bone placeholder:text-ash focus:outline-none focus-visible:outline-none"
        />
        {check === "checking" && <Loader2 className="h-4 w-4 animate-spin text-smoke" aria-hidden />}
        {check === "registered" && <Check className="h-4 w-4 text-lime" aria-hidden />}
        {value ? (
          <button type="button" onClick={() => onChange("")} className="rounded-full p-1.5 text-smoke hover:bg-white/5 hover:text-bone" aria-label="Clear recipient">
            <X className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={async () => {
              try {
                const t = await navigator.clipboard.readText();
                onChange(t.trim());
              } catch {}
            }}
            className="inline-flex items-center gap-1.5 rounded-full border border-line px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.12em] text-fog hover:border-line-strong hover:text-bone"
          >
            <ClipboardPaste className="h-3 w-3" /> Paste
          </button>
        )}
      </div>
      <div id={id ? `${id}-status` : undefined} className="mt-2 min-h-[18px] font-mono text-[11.5px]" aria-live="polite">
        <AnimatePresence mode="wait">
          {s && (
            <motion.span key={check} className={s.tone} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              {s.text}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      {recents.length > 0 && !value && (
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ash">Recent this session</span>
          {recents.map((r) => (
            <button key={r} type="button" onClick={() => onChange(r)} className="rounded-full border border-line px-2.5 py-1 font-mono text-[11px] text-fog hover:border-line-strong hover:text-bone">
              {shorten(r)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export { isSolanaAddress };
