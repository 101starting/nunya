"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { SendFlow, type LensState } from "./SendFlow";
import { FundFlow } from "./FundFlow";
import { ReceiveFlow } from "./ReceiveFlow";
import { PrivacyLens } from "./PrivacyLens";
import { AccessGate } from "./AccessGate";
import { SectionIndex } from "@/components/ui/Label";
import { MaskLines, Reveal } from "@/components/ui/Reveal";
import { NETWORK_LABEL } from "@/lib/config";
import { EASE_OUT } from "@/lib/motion";

type Tab = "send" | "fund" | "receive";
const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: "send", label: "Send", hint: "private → anyone" },
  { id: "fund", label: "Fund", hint: "public → private" },
  { id: "receive", label: "Receive", hint: "get paid quietly" },
];

export function AppSection() {
  const [tab, setTab] = useState<Tab>("send");
  const [lens, setLens] = useState<LensState>({ mode: "private", amount: "0", symbol: "SOL", recipient: "", sender: null });
  const onLens = useCallback((l: LensState) => setLens(l), []);

  // Hash routing: #send / #fund / #receive pick the tab and scroll here.
  useEffect(() => {
    const apply = () => {
      const h = window.location.hash.replace("#", "");
      if (h === "send" || h === "fund" || h === "receive") setTab(h);
    };
    apply();
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, []);

  useEffect(() => {
    (window as unknown as { __nunyaTab?: string }).__nunyaTab = tab;
    window.dispatchEvent(new CustomEvent("nunya:tab", { detail: tab }));
  }, [tab]);

  return (
    <section id="app" className="relative scroll-mt-24 py-28 sm:py-36" aria-labelledby="app-title">
      {/* anchors for nav links */}
      <span id="send" className="absolute top-0" aria-hidden />
      <span id="fund" className="absolute top-0" aria-hidden />
      <span id="receive" className="absolute top-0" aria-hidden />

      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-40 h-[60vh] w-[80vw] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse,rgba(198,255,74,.05),transparent_60%)]" />
      </div>

      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <div className="flex flex-col justify-between gap-8 md:flex-row md:items-end">
          <div>
            <SectionIndex n="02" title="The app" />
            <h2 id="app-title" className="mt-6 text-[clamp(2.6rem,6.5vw,5.5rem)] font-semibold leading-[0.92] tracking-[-0.05em]">
              <MaskLines lines={["Send it.", <span key="q" className="font-accent font-bold tracking-[-0.05em] text-lime">Quietly.</span>]} />
            </h2>
          </div>
          <Reveal delay={0.1} className="max-w-sm text-[15px] leading-relaxed text-fog md:pb-3">
            Real wallet, real signatures, real Solana {NETWORK_LABEL}. Fund a private balance, send without broadcasting the
            amount, and decrypt what comes back — all from this panel.{" "}
            <Link href="/app" className="text-bone underline decoration-line-strong underline-offset-4 transition-colors hover:decoration-lime">
              Open the full app
            </Link>{" "}
            for pay-me links, payroll and checkout.
          </Reveal>
        </div>

        <Reveal y={40} delay={0.1} className="mt-14">
          <div className="surface grid overflow-hidden rounded-[28px] lg:grid-cols-[1.25fr_1fr]">
            <div className="p-5 sm:p-8">
              <div role="tablist" aria-label="App mode" className="mb-6 flex items-center gap-1 rounded-full border border-line bg-ink p-1">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    role="tab"
                    id={`tab-${t.id}`}
                    aria-selected={tab === t.id}
                    aria-controls={`panel-${t.id}`}
                    onClick={() => {
                      setTab(t.id);
                      history.replaceState(null, "", `#${t.id}`);
                    }}
                    className={`relative flex-1 rounded-full px-3 py-2.5 text-sm transition-colors ${tab === t.id ? "text-bone" : "text-fog hover:text-bone"}`}
                  >
                    {tab === t.id && <motion.span layoutId="tab-pill" className="absolute inset-0 rounded-full border border-line-strong bg-white/[0.06]" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                    <span className="relative font-medium">{t.label}</span>
                    <span className="relative ml-2 hidden font-mono text-[10px] uppercase tracking-[0.14em] text-smoke xl:inline">{t.hint}</span>
                  </button>
                ))}
              </div>

              <AccessGate />

              <div className="mt-8">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={tab}
                    id={`panel-${tab}`}
                    role="tabpanel"
                    aria-labelledby={`tab-${tab}`}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.4, ease: EASE_OUT }}
                  >
                    {tab === "send" && <SendFlow onLens={onLens} />}
                    {tab === "fund" && <FundFlow onLens={onLens} />}
                    {tab === "receive" && <ReceiveFlow onLens={onLens} />}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
            <aside className="border-t border-line bg-ink/60 p-5 sm:p-8 lg:border-l lg:border-t-0" aria-label="Privacy lens">
              <PrivacyLens lens={lens} />
            </aside>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
