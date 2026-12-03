"use client";

import { useRef } from "react";
import { motion, useScroll, useTransform } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { LinkButton } from "@/components/ui/Button";
import { MaskLines, Reveal } from "@/components/ui/Reveal";
import { LINKS, NETWORK_LABEL } from "@/lib/config";

export function FinalCTA() {
  return (
    <section id="cta" className="relative overflow-hidden border-t border-line py-32 sm:py-44" aria-labelledby="cta-title">
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="absolute left-1/2 top-1/2 h-[70vh] w-[70vh] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(198,255,74,.12),transparent_62%)]" />
        <div className="absolute left-1/2 top-1/2 h-[46vh] w-[110vh] -translate-x-1/2 -translate-y-1/2 rotate-[-18deg] rounded-[50%] border border-lime/25" />
      </div>
      <div className="relative mx-auto max-w-[1240px] px-5 text-center sm:px-8">
        <h2 id="cta-title" className="text-[clamp(2.8rem,9vw,8.5rem)] font-semibold leading-[0.88] tracking-[-0.055em]">
          <MaskLines lines={["Got nothing", <span key="b">to <span className="font-accent font-bold tracking-[-0.05em] text-lime">explain?</span></span>]} />
        </h2>
        <Reveal delay={0.2}>
          <p className="mt-8 text-xl text-fog">Then stop broadcasting it.</p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <LinkButton href="/app/vault" size="lg">
              Open the quantum vault
            </LinkButton>
            <LinkButton href="#send" size="lg" variant="ghost">
              Go private
            </LinkButton>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export function Footer() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end end"] });
  const y = useTransform(scrollYProgress, [0, 1], ["40%", "0%"]);
  const opacity = useTransform(scrollYProgress, [0, 1], [0, 1]);

  const links = [
    { l: "Source code", h: LINKS.repo },
    { l: "Documentation", h: LINKS.docs },
    { l: "Helius Privacy", h: LINKS.heliusPrivacy },
    { l: "Security & audits", h: LINKS.security },
    { l: "Solana Explorer", h: LINKS.explorer },
    { l: "SDK", h: LINKS.sdk },
  ];

  return (
    <footer ref={ref} className="relative overflow-hidden border-t border-line pt-16">
      <div className="mx-auto grid max-w-[1240px] gap-10 px-5 sm:px-8 md:grid-cols-[1fr_auto]">
        <div>
          <Logo />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-smoke">
            An independent interface for Helius Privacy on Solana {NETWORK_LABEL}. Not affiliated with or endorsed by Helius.
            Not financial advice. Not anyone&apos;s business.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-16 gap-y-8">
          <ul className="grid gap-y-3 text-sm">
            <li className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-ash">App</li>
            {[
              ["Overview", "/app"],
              ["Pay-me links", "/app/request"],
              ["Payroll", "/app/payroll"],
              ["Checkout", "/app/checkout"],
              ["Quantum vault", "/app/vault"],
              ["Verify it yourself", "/verify"],
            ].map(([l, h]) => (
              <li key={h}>
                <a href={h} className="text-fog transition-colors hover:text-bone">
                  {l}
                </a>
              </li>
            ))}
          </ul>
          <ul className="grid grid-cols-2 content-start gap-x-10 gap-y-3 text-sm">
            <li className="col-span-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-ash">Infrastructure</li>
            {links.map((x) => (
              <li key={x.l}>
                <a href={x.h} target="_blank" rel="noreferrer noopener" className="group inline-flex items-center gap-1 text-fog transition-colors hover:text-bone">
                  {x.l}
                  <ArrowUpRight className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="mx-auto mt-14 flex max-w-[1240px] items-center justify-between px-5 font-mono text-[10.5px] uppercase tracking-[0.18em] text-ash sm:px-8">
        <span className="flex items-center gap-5">
          <span>© {new Date().getFullYear()} NUNYA</span>
          <a href="/terms" className="transition-colors hover:text-fog">Terms</a>
          <a href="/privacy" className="transition-colors hover:text-fog">Privacy</a>
        </span>
        <span className="flex items-center gap-2">
          <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-lime" aria-hidden /> {NETWORK_LABEL}
        </span>
      </div>
      <motion.div style={{ y, opacity }} className="pointer-events-none mt-6 select-none text-center leading-[0.75]" aria-hidden>
        <span className="block bg-gradient-to-b from-white/[0.09] to-transparent bg-clip-text text-[clamp(6rem,27vw,26rem)] font-semibold tracking-[-0.07em] text-transparent">
          NUNYA
        </span>
      </motion.div>
    </footer>
  );
}
