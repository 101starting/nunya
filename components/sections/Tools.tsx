"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { SectionIndex } from "@/components/ui/Label";
import { MaskLines, Reveal } from "@/components/ui/Reveal";
import { EASE_OUT } from "@/lib/motion";

const TOOLS = [
  {
    href: "/app/vault",
    n: "01",
    title: "Quantum vault",
    line: "Park SOL behind hash-based one-time signatures instead of your wallet's key. Built to outlast a quantum computer.",
    tag: "for the long term",
    glyph: "vault",
  },
  {
    href: "/app/request",
    n: "02",
    title: "Pay-me links",
    line: "Send a link, get paid. The amount is encrypted onchain — only you and the payer know it.",
    tag: "for freelancers",
    glyph: "link",
  },
  {
    href: "/app/payroll",
    n: "03",
    title: "Payroll",
    line: "Paste a list, sign once per fifteen people. Nobody sees anyone else's number.",
    tag: "for teams and DAOs",
    glyph: "payroll",
  },
  {
    href: "/app",
    n: "04",
    title: "Private ledger",
    line: "Your decrypted history, what the chain can see per transaction, and a CSV for your accountant.",
    tag: "for everyone",
    glyph: "ledger",
  },
  {
    href: "/app/checkout",
    n: "05",
    title: "Checkout",
    line: "Orders, QR at the counter, a button for your site. Paid flips on its own.",
    tag: "for merchants",
    glyph: "checkout",
  },
] as const;

export function Tools() {
  return (
    <section id="tools" className="relative scroll-mt-20 border-t border-line py-28 sm:py-36" aria-labelledby="tools-title">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-end">
          <div>
            <SectionIndex n="03" title="Tools" />
            <h2 id="tools-title" className="mt-6 text-[clamp(2.4rem,5.6vw,4.8rem)] font-semibold leading-[0.92] tracking-[-0.05em]">
              <MaskLines lines={["More than a", <span key="b">send <span className="font-accent font-bold tracking-[-0.05em] text-lime">button.</span></span>]} />
            </h2>
          </div>
          <Reveal delay={0.1} className="max-w-sm text-[15px] leading-relaxed text-fog md:pb-3">
            The ways money actually moves — invoices, payroll, checkout — without publishing the numbers.
          </Reveal>
        </div>

        <ul className="mt-16 border-t border-line">
          {TOOLS.map((t, i) => (
            <motion.li
              key={t.href}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-10% 0px" }}
              transition={{ duration: 0.8, ease: EASE_OUT, delay: i * 0.07 }}
              className="border-b border-line"
            >
              <Link href={t.href} className="group relative isolate grid items-center gap-4 py-8 pl-4 transition-colors sm:pl-6 md:grid-cols-[64px_minmax(0,1.1fr)_minmax(0,1fr)_140px_40px] md:gap-8">
                <span className="pointer-events-none absolute inset-0 -z-10 origin-left scale-x-0 bg-gradient-to-r from-lime/[0.09] via-lime/[0.03] to-transparent transition-transform duration-700 ease-[cubic-bezier(.16,1,.3,1)] group-hover:scale-x-100" aria-hidden />
                <span className="font-mono text-sm text-lime">{t.n}</span>
                <span>
                  <span className="block text-[clamp(1.6rem,3vw,2.4rem)] font-semibold leading-none tracking-[-0.04em] transition-transform duration-500 ease-[cubic-bezier(.16,1,.3,1)] group-hover:translate-x-2">{t.title}</span>
                  <span className="mt-2 block font-mono text-[11px] uppercase tracking-[0.18em] text-smoke">{t.tag}</span>
                </span>
                <span className="text-[15px] leading-relaxed text-fog">{t.line}</span>
                <span className="hidden md:block" aria-hidden>
                  <Glyph kind={t.glyph} />
                </span>
                <span className="hidden h-10 w-10 items-center justify-center rounded-full border border-line text-fog transition-colors group-hover:border-lime/50 group-hover:bg-lime group-hover:text-ink md:flex" aria-hidden>
                  <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:rotate-45" />
                </span>
              </Link>
            </motion.li>
          ))}
        </ul>
        <Reveal className="mt-10 flex justify-center">
          <Link href="/app" className="inline-flex h-14 items-center gap-2 rounded-full border border-line-strong px-7 text-[15px] transition-colors hover:border-lime/50 hover:text-lime">
            Open the app <ArrowUpRight className="h-4 w-4" />
          </Link>
        </Reveal>
      </div>
    </section>
  );
}

/** Small, quiet line drawings. They wake up on hover. */
function Glyph({ kind }: { kind: (typeof TOOLS)[number]["glyph"] }) {
  const base = "transition-all duration-500 ease-[cubic-bezier(.16,1,.3,1)]";
  if (kind === "link")
    return (
      <svg viewBox="0 0 140 64" className="h-16 w-full">
        <rect x="18" y="8" width="104" height="48" rx="8" fill="none" stroke="rgba(236,239,232,.18)" />
        <rect x="30" y="20" width="36" height="5" rx="1" fill="rgba(236,239,232,.35)" />
        <rect x="30" y="32" width="58" height="9" rx="1.5" className={`${base} fill-lime/40 group-hover:fill-lime`} />
        <circle cx="106" cy="22" r="4" className={`${base} fill-ash group-hover:fill-lime`} />
      </svg>
    );
  if (kind === "vault")
    return (
      <svg viewBox="0 0 140 64" className="h-16 w-full">
        {/* a chain of one-time keys: each is used once, then the next takes over */}
        {[24, 54, 84, 114].map((x, i) => (
          <g key={x}>
            {i < 3 && <path d={`M${x + 9} 32 H${x + 21}`} stroke="rgba(236,239,232,.18)" strokeDasharray="2 3" />}
            <rect x={x - 8} y="24" width="16" height="16" rx="4" fill={i === 0 ? "rgba(236,239,232,.14)" : "none"} stroke="rgba(236,239,232,.25)" className={`${base} ${i === 1 ? "fill-lime/40 group-hover:fill-lime group-hover:stroke-lime" : ""}`} style={{ transitionDelay: `${i * 60}ms` }} />
          </g>
        ))}
      </svg>
    );
  if (kind === "payroll")
    return (
      <svg viewBox="0 0 140 64" className="h-16 w-full">
        <circle cx="20" cy="32" r="6" className={`${base} fill-lime/50 group-hover:fill-lime`} />
        {[10, 25, 39, 54].map((y, i) => (
          <g key={y}>
            <path d={`M26 32 C 60 32, 70 ${y}, 112 ${y}`} fill="none" stroke="rgba(236,239,232,.18)" strokeDasharray="3 4" className={`${base} group-hover:stroke-lime/60`} style={{ transitionDelay: `${i * 60}ms` }} />
            <circle cx="118" cy={y} r="4" fill="rgba(236,239,232,.4)" />
          </g>
        ))}
      </svg>
    );
  if (kind === "ledger")
    return (
      <svg viewBox="0 0 140 64" className="h-16 w-full">
        {[12, 28, 44].map((y, i) => (
          <g key={y}>
            <rect x="16" y={y} width="34" height="5" rx="1" fill="rgba(236,239,232,.3)" />
            <rect x="80" y={y - 1} width={i === 1 ? 30 : 44} height="7" rx="1.5" className={`${base} fill-lime/35 group-hover:fill-lime`} style={{ transitionDelay: `${i * 70}ms` }} />
          </g>
        ))}
      </svg>
    );
  return (
    <svg viewBox="0 0 140 64" className="h-16 w-full">
      {Array.from({ length: 25 }).map((_, i) => {
        const x = 46 + (i % 5) * 10;
        const y = 8 + Math.floor(i / 5) * 10;
        const on = [0, 1, 4, 5, 7, 9, 12, 15, 17, 19, 20, 21, 24].includes(i);
        return <rect key={i} x={x} y={y} width="8" height="8" rx="1.5" className={`${base} ${on ? "fill-[rgba(236,239,232,.45)] group-hover:fill-lime" : "fill-[rgba(236,239,232,.08)]"}`} style={{ transitionDelay: `${i * 12}ms` }} />;
      })}
    </svg>
  );
}
