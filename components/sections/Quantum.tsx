"use client";

import { useEffect, useState } from "react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { useRef } from "react";
import { ArrowUpRight } from "lucide-react";
import { SectionIndex } from "@/components/ui/Label";
import { MaskLines, Reveal } from "@/components/ui/Reveal";
import { LinkButton } from "@/components/ui/Button";
import { EASE_OUT } from "@/lib/motion";

const KEYS = 9;

/** One reused wallet key vs. a chain of one-time vault keys. The vault track advances on a loop. */
function KeyTracks() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { margin: "-15% 0px" });
  const [step, setStep] = useState(3);
  useEffect(() => {
    if (reduce || !inView) return;
    const id = setInterval(() => setStep((s) => (s + 1) % (KEYS + 1)), 1300);
    return () => clearInterval(id);
  }, [reduce, inView]);
  const current = Math.min(step, KEYS - 1);

  return (
    <div ref={ref} className="surface mt-16 grid overflow-hidden rounded-[28px] md:grid-cols-2">
      {/* wallet: one key, forever */}
      <div className="p-6 sm:p-9">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Your wallet · elliptic curve</div>
        <svg viewBox="0 0 420 150" className="mt-6 w-full" role="img" aria-label="One wallet key signs every transaction">
          {Array.from({ length: 7 }, (_, i) => {
            const y = 18 + i * 19;
            return (
              <g key={i}>
                <path d={`M70 75 C 170 75, 210 ${y}, 330 ${y}`} fill="none" stroke="rgba(236,239,232,.16)" strokeDasharray="3 5" />
                <rect x="334" y={y - 4} width={34 + ((i * 17) % 30)} height="8" rx="2" fill="rgba(236,239,232,.22)" />
              </g>
            );
          })}
          <circle cx="56" cy="75" r="22" fill="none" stroke="rgba(236,239,232,.5)" strokeWidth="1.5" />
          <circle cx="56" cy="75" r="7" fill="#ECEFE8" />
        </svg>
        <p className="mt-6 text-xl font-semibold tracking-[-0.03em]">One key signs everything, forever.</p>
        <p className="mt-2 max-w-sm text-[15px] leading-relaxed text-fog">Break it once and every signature after that can be forged. That is the part a quantum computer is good at.</p>
      </div>

      {/* vault: a fresh key per spend */}
      <div className="border-t border-line bg-ink/60 p-6 sm:p-9 md:border-l md:border-t-0">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-lime">Quantum Vault · hash-based</div>
        <svg viewBox="0 0 420 150" className="mt-6 w-full" role="img" aria-label="The vault uses a new key for every spend">
          {Array.from({ length: KEYS }, (_, i) => {
            const x = 22 + i * 47;
            const spent = i < current, live = i === current;
            return (
              <g key={i}>
                {i < KEYS - 1 && <path d={`M${x + 15} 75 H${x + 32}`} stroke={spent ? "rgba(198,255,74,.5)" : "rgba(236,239,232,.16)"} strokeDasharray={spent ? undefined : "2 4"} />}
                <motion.rect
                  x={x - 15}
                  y={60}
                  width="30"
                  height="30"
                  rx="8"
                  initial={false}
                  animate={{ fill: live ? "#C6FF4A" : spent ? "rgba(198,255,74,.10)" : "rgba(236,239,232,0)", stroke: live ? "#C6FF4A" : spent ? "rgba(198,255,74,.35)" : "rgba(236,239,232,.28)", scale: live ? 1.12 : 1 }}
                  transition={{ duration: 0.5, ease: EASE_OUT }}
                  style={{ transformOrigin: `${x}px 75px` }}
                  strokeWidth="1.5"
                />
                {spent && <path d={`M${x - 6} 75 l4 4 l8 -9`} fill="none" stroke="rgba(198,255,74,.7)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />}
                <text x={x} y={112} textAnchor="middle" className="font-mono" fontSize="9" fill={live ? "#C6FF4A" : "rgba(236,239,232,.3)"}>
                  {String(i + 1).padStart(2, "0")}
                </text>
              </g>
            );
          })}
          <text x="22" y="36" className="font-mono" fontSize="10" fill="rgba(236,239,232,.45)" letterSpacing="1.5">
            KEY {String(current + 1).padStart(2, "0")} SIGNS · THEN RETIRES
          </text>
        </svg>
        <p className="mt-6 text-xl font-semibold tracking-[-0.03em]">A fresh key for every spend.</p>
        <p className="mt-2 max-w-sm text-[15px] leading-relaxed text-fog">Each key signs once, names the next, and is done. There is no long-lived key to break, and nothing to attack but SHA-256.</p>
      </div>
    </div>
  );
}

const FACTS = [
  { n: "24", h: "words", t: "Your vault phrase is generated in your browser tab. It is never stored and never sent." },
  { n: "1", h: "use per key", t: "Every withdrawal names its amount and destination, spends its key, and installs the next one." },
  { n: "0", h: "elliptic curves", t: "The vault's signature is hashes all the way down. No curve for a quantum computer to solve." },
];

export function Quantum() {
  return (
    <section id="quantum" className="relative scroll-mt-20 overflow-hidden border-t border-line py-28 sm:py-36" aria-labelledby="quantum-title">
      <div className="pointer-events-none absolute right-[-20%] top-[-10%] h-[70vh] w-[70vh] rounded-full bg-[radial-gradient(circle,rgba(198,255,74,.07),transparent_62%)]" aria-hidden />
      <div className="relative mx-auto max-w-[1240px] px-5 sm:px-8">
        <SectionIndex n="01" title="Quantum vault" />
        <div className="mt-6 grid items-end gap-10 lg:grid-cols-[1.5fr_1fr]">
          <h2 id="quantum-title" className="text-[clamp(2.6rem,6.2vw,5.4rem)] font-semibold leading-[0.9] tracking-[-0.055em]">
            <MaskLines
              lines={[
                "Your keys have",
                <span key="b">
                  an <span className="font-accent font-bold tracking-[-0.05em] text-lime">expiry date.</span>
                </span>,
              ]}
            />
          </h2>
          <Reveal delay={0.15}>
            <p className="max-w-md text-[17px] leading-relaxed text-fog">
              Every Solana wallet signs with elliptic-curve math. A large enough quantum computer undoes it and signs as you. Nobody knows the date.{" "}
              <span className="text-bone">The Quantum Vault doesn&apos;t need to.</span> It moves SOL with hash-based one-time signatures, the kind of cryptography built to survive that day.
            </p>
          </Reveal>
        </div>

        <Reveal>
          <KeyTracks />
        </Reveal>

        <div className="mt-4 grid gap-px overflow-hidden rounded-[24px] border border-line bg-line md:grid-cols-3">
          {FACTS.map((f, i) => (
            <Reveal key={f.h} delay={i * 0.08} className="bg-ink p-6 sm:p-8">
              <div className="flex items-baseline gap-3">
                <span className="text-[clamp(3rem,6vw,4.6rem)] font-semibold leading-none tracking-[-0.06em] text-lime tabular">{f.n}</span>
                <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-smoke">{f.h}</span>
              </div>
              <p className="mt-4 text-[15px] leading-relaxed text-fog">{f.t}</p>
            </Reveal>
          ))}
        </div>

        <Reveal className="mt-14 grid items-center gap-8 lg:grid-cols-[1fr_auto]">
          <div className="grid gap-6 sm:grid-cols-2">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-lime">Quantum-resistant today</div>
              <p className="mt-2 text-[15px] leading-relaxed text-bone">SOL and USDC sitting in your Quantum Vault. Get paid privately, then move it in. Live on Solana mainnet.</p>
            </div>
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-smoke">Alongside it</div>
              <p className="mt-2 text-[15px] leading-relaxed text-fog">Private transfers, pay links, payroll and checkout run on Helius Privacy: amounts encrypted and proven with zero-knowledge proofs.</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-3 justify-self-start lg:justify-self-end">
            <LinkButton href="/app/vault" size="lg" className="group">
              Open the quantum vault
              <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </LinkButton>
            <LinkButton href="/verify" size="lg" variant="ghost">
              Verify it yourself
            </LinkButton>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
