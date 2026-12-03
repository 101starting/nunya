"use client";

import { motion } from "motion/react";
import { EASE_OUT } from "@/lib/motion";

/** Consistent page opener for app tools: index, editorial title with a lime accent word, one-line purpose. */
export function PageHeader({
  index,
  title,
  accent,
  description,
  actions,
}: {
  index: string;
  title: string;
  accent?: string;
  description: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-10 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
      <div className="max-w-2xl">
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: EASE_OUT }}
          className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.2em] text-smoke"
        >
          <span className="text-lime">{index}</span>
          <span className="h-px w-8 bg-line-strong" aria-hidden />
        </motion.div>
        <h1 className="mt-4 overflow-hidden text-[clamp(2.2rem,4.6vw,3.6rem)] font-semibold leading-[0.95] tracking-[-0.05em]">
          <motion.span className="block" initial={{ y: "105%" }} animate={{ y: "0%" }} transition={{ duration: 0.9, ease: EASE_OUT }}>
            {title} {accent && <span className="font-accent font-bold tracking-[-0.05em] text-lime">{accent}</span>}
          </motion.span>
        </h1>
        <motion.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: EASE_OUT, delay: 0.15 }}
          className="mt-4 max-w-xl text-[15px] leading-relaxed text-fog"
        >
          {description}
        </motion.p>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** Dark panel used for tool bodies. */
export function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`surface rounded-[24px] p-5 sm:p-7 ${className}`}>{children}</section>;
}
