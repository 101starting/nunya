"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Copy } from "lucide-react";

export function CopyButton({ value, label = "Copy", className = "" }: { value: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch {}
      }}
      className={`group inline-flex h-9 items-center gap-2 rounded-full border border-line px-3.5 text-[13px] text-fog transition-colors hover:border-line-strong hover:text-bone ${className}`}
      aria-label={done ? "Copied" : `${label} to clipboard`}
    >
      <span className="relative h-3.5 w-3.5">
        <AnimatePresence initial={false}>
          <motion.span
            key={done ? "c" : "p"}
            className={`absolute inset-0 ${done ? "text-lime" : ""}`}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            {done ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : <Copy className="h-3.5 w-3.5" />}
          </motion.span>
        </AnimatePresence>
      </span>
      <span aria-live="polite">{done ? "Copied" : label}</span>
    </button>
  );
}
