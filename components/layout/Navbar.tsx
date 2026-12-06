"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { Logo } from "@/components/ui/Logo";
import { WalletButton } from "@/components/wallet/WalletButton";
import { ContractPill, XLink } from "./Social";
import { SoundToggle } from "@/components/audio/Ambient";
import { NETWORK, NETWORK_LABEL } from "@/lib/config";
import { EASE_OUT } from "@/lib/motion";

const LINKS = [
  { id: "quantum", label: "Quantum" },
  { id: "send", label: "Send" },
  { id: "tools", label: "Tools" },
  { id: "how", label: "How it works" },
] as const;

export function Navbar() {
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);

  useMotionValueEvent(scrollY, "change", (v) => setScrolled(v > 24));

  // Active section tracking. "send"/"receive" share the app section; the tab decides which.
  useEffect(() => {
    const app = document.getElementById("app");
    const how = document.getElementById("how");
    const tools = document.getElementById("tools");
    const onTab = (e: Event) => {
      const tab = (e as CustomEvent<string>).detail;
      if (app && isInView(app) && tab) setActive("send");
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (!en.isIntersecting) continue;
          if (en.target === how) setActive("how");
          else if (en.target === tools) setActive("tools");
          else if (en.target !== app) setActive(null);
          if (en.target === app) setActive("send");
        }
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    if (app) io.observe(app);
    if (how) io.observe(how);
    if (tools) io.observe(tools);
    for (const id of ["memory", "trust", "cta"]) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    const onScroll = () => {
      if (window.scrollY < window.innerHeight * 0.5) setActive(null);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("nunya:tab", onTab);
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("nunya:tab", onTab);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = menu ? "hidden" : "";
  }, [menu]);

  return (
    <motion.header
      className="fixed inset-x-0 top-0 z-50 flex justify-center px-3 pt-3 sm:px-5 sm:pt-4"
      initial={{ y: -24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.9, ease: EASE_OUT, delay: 1.1 }}
    >
      <nav
        aria-label="Primary"
        className={`flex w-full max-w-[1240px] items-center justify-between rounded-full border px-3 py-2 transition-[background,border-color,backdrop-filter,box-shadow] duration-500 sm:px-4 ${
          scrolled
            ? "border-line bg-ink/60 shadow-[0_10px_40px_-20px_rgba(0,0,0,.9)] backdrop-blur-xl backdrop-saturate-150"
            : "border-transparent bg-transparent"
        }`}
      >
        <a href="#top" className="rounded-full px-2 py-1" aria-label="NUNYA home">
          <Logo />
        </a>

        <ul className="relative hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <li key={l.id}>
              <a
                href={`#${l.id}`}
                className={`relative block rounded-full px-4 py-2 text-[13px] transition-colors ${active === l.id ? "text-bone" : "text-fog hover:text-bone"}`}
                aria-current={active === l.id ? "true" : undefined}
              >
                {active === l.id && (
                  <motion.span layoutId="nav-active" className="absolute inset-0 rounded-full border border-line-strong bg-white/[0.05]" transition={{ type: "spring", stiffness: 400, damping: 34 }} />
                )}
                <span className="relative">{l.label}</span>
              </a>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <ContractPill className="hidden xl:inline-flex" />
          <ContractPill compact className="inline-flex xl:hidden" />
          <XLink className="hidden lg:inline-flex" />
          <span
            className="hidden items-center gap-2 rounded-full border border-line px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-fog sm:inline-flex"
            title={`Connected to Solana ${NETWORK_LABEL}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${NETWORK === "mainnet" ? "bg-lime" : "bg-amber"} animate-pulse-soft`} aria-hidden />
            {NETWORK_LABEL}
          </span>
          <Link
            href="/app"
            className="hidden h-9 items-center rounded-full border border-line-strong px-4 text-[13px] text-bone transition-colors hover:border-lime/50 hover:text-lime lg:inline-flex"
          >
            Open app
          </Link>
          <SoundToggle />
          <WalletButton compact />
          <button
            className="relative flex h-9 w-9 sm:ml-1 items-center justify-center rounded-full border border-line md:hidden"
            aria-label={menu ? "Close menu" : "Open menu"}
            aria-expanded={menu}
            onClick={() => setMenu((m) => !m)}
          >
            <span className={`absolute h-px w-4 bg-bone transition-transform duration-300 ${menu ? "rotate-45" : "-translate-y-[3px]"}`} />
            <span className={`absolute h-px w-4 bg-bone transition-transform duration-300 ${menu ? "-rotate-45" : "translate-y-[3px]"}`} />
          </button>
        </div>
      </nav>

      <AnimatePresence>
        {menu && (
          <motion.div
            className="fixed inset-0 -z-10 bg-ink/95 backdrop-blur-xl md:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <ul className="flex h-full flex-col justify-center gap-2 px-8">
              {LINKS.map((l, i) => (
                <motion.li key={l.id} initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 10, opacity: 0 }} transition={{ delay: 0.05 + i * 0.06, duration: 0.6, ease: EASE_OUT }}>
                  <a href={`#${l.id}`} onClick={() => setMenu(false)} className="block py-2 text-5xl font-semibold tracking-[-0.04em]">
                    {l.label}
                  </a>
                </motion.li>
              ))}
              <motion.li initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.25, duration: 0.6, ease: EASE_OUT }}>
                <Link href="/app" onClick={() => setMenu(false)} className="block py-2 text-5xl font-semibold tracking-[-0.04em] text-lime">
                  Open app
                </Link>
              </motion.li>
              <motion.li initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="mt-8 flex items-center gap-2">
                <ContractPill />
                <XLink />
              </motion.li>
              <motion.li initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }} className="mt-4 font-mono text-[11px] uppercase tracking-[0.2em] text-smoke">
                Solana {NETWORK_LABEL} · Helius Privacy
              </motion.li>
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
}

function isInView(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  return r.top < window.innerHeight * 0.8 && r.bottom > window.innerHeight * 0.2;
}
