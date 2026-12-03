"use client";

import { motion } from "motion/react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { MODES, FIELD_LABEL, type Field, type ModeId, type Visibility } from "@/lib/privacy/modes";

export function PrivacyModeSelector({
  value,
  onChange,
  disabledModes = {},
}: {
  value: ModeId;
  onChange: (m: ModeId) => void;
  disabledModes?: Partial<Record<ModeId, string>>;
}) {
  return (
    <div>
      <div role="radiogroup" aria-label="Privacy mode" className="grid grid-cols-3 gap-1 rounded-2xl border border-line bg-ink p-1">
        {MODES.map((m) => {
          const reason = !m.available ? m.unavailableReason : disabledModes[m.id];
          const disabled = Boolean(reason);
          const active = value === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={active}
              aria-disabled={disabled}
              title={reason}
              onClick={() => !disabled && onChange(m.id)}
              className={`relative rounded-xl px-2 py-2.5 text-left transition-colors sm:px-3 ${disabled ? "cursor-not-allowed opacity-45" : "hover:bg-white/[0.03]"}`}
            >
              {active && <motion.span layoutId="mode-pill" className="absolute inset-0 rounded-xl border border-lime/40 bg-lime/[0.07]" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
              <span className="relative block font-mono text-[9.5px] uppercase tracking-[0.16em] text-smoke">
                {m.tag}
                {!m.available && <Lock className="ml-1 inline h-2.5 w-2.5 -translate-y-px" />}
              </span>
              <span className={`relative mt-1 block text-[13px] font-medium leading-tight sm:text-sm ${active ? "text-bone" : "text-fog"}`}>{m.name}</span>
            </button>
          );
        })}
      </div>
      <ModeExplainer mode={value} reason={disabledModes[value]} />
    </div>
  );
}

function ModeExplainer({ mode, reason }: { mode: ModeId; reason?: string }) {
  const m = MODES.find((x) => x.id === mode)!;
  return (
    <motion.div key={mode} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="mt-4">
      <p className="text-sm leading-relaxed text-fog">{m.blurb}</p>
      <RevealMatrix reveals={m.reveals} className="mt-4" />
      {reason && <p className="mt-3 font-mono text-[11.5px] text-amber">{reason}</p>}
    </motion.div>
  );
}

export function RevealMatrix({ reveals, className = "" }: { reveals: Record<Field, Visibility>; className?: string }) {
  return (
    <dl className={`grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-4 ${className}`}>
      {(Object.keys(FIELD_LABEL) as Field[]).map((f) => {
        const hidden = reveals[f] === "hidden";
        return (
          <div key={f} className="bg-ink-2 px-3 py-2.5">
            <dt className="font-mono text-[10px] uppercase tracking-[0.16em] text-smoke">{FIELD_LABEL[f]}</dt>
            <dd className={`mt-1 flex items-center gap-1.5 text-[13px] ${hidden ? "text-lime" : "text-fog"}`}>
              {hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {hidden ? "Encrypted" : "Public"}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
