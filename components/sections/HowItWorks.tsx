"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { SectionIndex } from "@/components/ui/Label";
import { MaskLines } from "@/components/ui/Reveal";
import { EASE_OUT } from "@/lib/motion";

const STEPS = [
  {
    n: "01",
    k: "FUND",
    title: "Move assets into your private balance.",
    body: "Deposit SOL from your wallet into the Default Ring. The deposit is public; the balance it creates is encrypted to keys only you derive.",
    meta: "deposit · no proof required",
  },
  {
    n: "02",
    k: "SEND",
    title: "Choose what your transaction reveals.",
    body: "A Groth16 proof shows the math adds up without showing the numbers. The Solana Privacy Program verifies it onchain. You sign; you pay the fee.",
    meta: "transact · zk proof · owner signature",
  },
  {
    n: "03",
    k: "RECEIVE",
    title: "Get on with your business.",
    body: "The recipient's app finds the encrypted note by view tag and decrypts it locally. Spend it privately, or withdraw to public when you need to.",
    meta: "sync · decrypt locally",
  },
];

export function HowItWorks() {
  const [active, setActive] = useState(0);
  const refs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    refs.current.forEach((r) => r && io.observe(r));
    return () => io.disconnect();
  }, []);

  return (
    <section id="how" className="relative scroll-mt-20 py-28 sm:py-36" aria-labelledby="how-title">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <SectionIndex n="05" title="How it works" />
        <h2 id="how-title" className="mt-6 max-w-[900px] text-[clamp(2.4rem,5.6vw,4.8rem)] font-semibold leading-[0.92] tracking-[-0.05em]">
          <MaskLines lines={["Three moves.", <span key="b" className="text-smoke">Zero explaining.</span>]} />
        </h2>

        <div className="mt-16 grid gap-10 lg:grid-cols-[1fr_1fr] lg:gap-20">
          {/* Sticky visual */}
          <div className="sticky top-20 z-10 -mx-5 bg-ink/85 px-5 py-4 backdrop-blur-md sm:-mx-8 sm:px-8 lg:top-28 lg:mx-0 lg:h-[min(70vh,560px)] lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
            <div className="relative mx-auto aspect-[4/3] max-h-[38vh] w-full overflow-hidden rounded-[24px] border border-line bg-[#060706] lg:aspect-auto lg:h-full lg:max-h-none">
              <div className="absolute inset-0 grid-lines opacity-50" aria-hidden />
              <StepScene step={active} />
              <div className="absolute left-4 top-4 flex gap-1.5" aria-hidden>
                {STEPS.map((s, i) => (
                  <span key={s.k} className={`h-1 rounded-full transition-all duration-500 ${i === active ? "w-8 bg-lime" : "w-3 bg-ash"}`} />
                ))}
              </div>
              <AnimatePresence mode="wait">
                <motion.div key={active} className="absolute bottom-4 left-4 font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  {STEPS[active].meta}
                </motion.div>
              </AnimatePresence>
            </div>
          </div>

          {/* Steps */}
          <div>
            {STEPS.map((s, i) => (
              <div key={s.k} ref={(el) => void (refs.current[i] = el)} data-i={i} className="flex min-h-[62vh] flex-col justify-center border-t border-line py-12 first:border-t-0 lg:min-h-[78vh]">
                <div className={`flex items-baseline gap-4 transition-opacity duration-500 ${active === i ? "opacity-100" : "opacity-35"}`}>
                  <span className="font-mono text-sm text-lime">{s.n}</span>
                  <span className="font-mono text-[12px] uppercase tracking-[0.24em] text-fog">— {s.k}</span>
                </div>
                <h3 className={`mt-5 text-[clamp(1.8rem,3.4vw,2.8rem)] font-semibold leading-[1.02] tracking-[-0.04em] transition-colors duration-500 ${active === i ? "text-bone" : "text-ash"}`}>{s.title}</h3>
                <p className={`mt-5 max-w-md text-[15px] leading-relaxed transition-colors duration-500 ${active === i ? "text-fog" : "text-ash"}`}>{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** One continuous scene, three states: tokens enter the vault, a packet crosses the lattice, the receiver lights up. */
function StepScene({ step }: { step: number }) {
  const lattice = Array.from({ length: 5 }, (_, r) => Array.from({ length: 6 }, (_, c) => ({ x: 150 + c * 22 + (r % 2) * 11, y: 110 + r * 20 })));
  const path = [
    { x: 120, y: 150 },
    { x: 172, y: 130 },
    { x: 216, y: 170 },
    { x: 260, y: 150 },
  ];

  return (
    <svg viewBox="0 0 400 300" className="absolute inset-0 h-full w-full" aria-hidden>
      <defs>
        <radialGradient id="vg" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#c6ff4a" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#c6ff4a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="orbF" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#2b3226" />
          <stop offset="100%" stopColor="#030403" />
        </radialGradient>
      </defs>

      {/* Lattice — the encrypted network */}
      {lattice.flat().map((p, i) => (
        <motion.circle key={i} cx={p.x} cy={p.y} r={1.4} fill="#ecefe8" initial={false} animate={{ opacity: step === 1 ? 0.45 : 0.1 }} transition={{ duration: 0.6, delay: (i % 7) * 0.02 }} />
      ))}

      {/* Vault / pool orb (always present: visual continuity) */}
      <motion.g initial={false} animate={{ x: step === 0 ? 0 : step === 1 ? -80 : -120, scale: step === 2 ? 0.7 : 1 }} transition={{ duration: 0.9, ease: EASE_OUT }} style={{ originX: "200px", originY: "150px" }}>
        <circle cx="200" cy="150" r="70" fill="url(#vg)" />
        <circle cx="200" cy="150" r="34" fill="url(#orbF)" stroke="rgba(255,255,255,.12)" />
        <ellipse cx="200" cy="150" rx="54" ry="14" fill="none" stroke="#c6ff4a" strokeWidth="1.4" transform="rotate(-22 200 150)" />
      </motion.g>

      {/* 01 — tokens flow in */}
      <AnimatePresence>
        {step === 0 &&
          [0, 1, 2, 3, 4].map((i) => (
            <motion.g key={`tok${i}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <motion.circle
                r="5"
                fill="#0b0d0c"
                stroke="#ecefe8"
                strokeOpacity="0.7"
                initial={{ cx: 40, cy: 110 + i * 20 }}
                animate={{ cx: [40, 120, 200], cy: [110 + i * 20, 130 + i * 10, 150], opacity: [0, 1, 0], fill: ["#0b0d0c", "#0b0d0c", "#c6ff4a"] }}
                transition={{ duration: 2.4, repeat: Infinity, delay: i * 0.45, ease: "easeInOut" }}
              />
            </motion.g>
          ))}
      </AnimatePresence>
      {step === 0 && (
        <motion.text initial={{ opacity: 0 }} animate={{ opacity: 1 }} x="24" y="92" fill="#6b706a" fontSize="9" fontFamily="ui-monospace,monospace" letterSpacing="1.5">
          PUBLIC WALLET
        </motion.text>
      )}

      {/* 02 — a packet crosses the lattice, payload redacted */}
      <AnimatePresence>
        {step === 1 && (
          <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.path d={`M${path.map((p) => `${p.x} ${p.y}`).join(" L")}`} fill="none" stroke="#c6ff4a" strokeOpacity="0.5" strokeDasharray="3 4" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: EASE_OUT }} />
            <motion.g animate={{ x: path.map((p) => p.x - 120), y: path.map((p) => p.y - 150) }} transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}>
              <circle cx="120" cy="150" r="4" fill="#c6ff4a" />
              <rect x="128" y="136" width="30" height="5" rx="1" fill="#c6ff4a" opacity="0.8" />
              <rect x="128" y="144" width="18" height="5" rx="1" fill="#c6ff4a" opacity="0.5" />
            </motion.g>
            <circle cx="300" cy="150" r="7" fill="#0b0d0c" stroke="#ecefe8" strokeOpacity="0.5" />
          </motion.g>
        )}
      </AnimatePresence>

      {/* 03 — receiver activates */}
      <AnimatePresence>
        {step === 2 && (
          <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.line x1="116" y1="150" x2="262" y2="150" stroke="#c6ff4a" strokeOpacity="0.4" strokeDasharray="3 4" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8 }} />
            {[0, 1, 2].map((i) => (
              <motion.circle key={i} cx="280" cy="150" fill="none" stroke="#c6ff4a" initial={{ r: 10, opacity: 0.8 }} animate={{ r: 60, opacity: 0 }} transition={{ duration: 2.2, repeat: Infinity, delay: i * 0.7, ease: "easeOut" }} />
            ))}
            <motion.circle cx="280" cy="150" r="14" fill="#c6ff4a" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 200, damping: 14, delay: 0.3 }} style={{ originX: "280px", originY: "150px" }} />
            <motion.path d="M273 150 L278 155 L288 144" fill="none" stroke="#070707" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.6, duration: 0.5 }} />
            <motion.text x="252" y="190" fill="#c6ff4a" fontSize="9" fontFamily="ui-monospace,monospace" letterSpacing="1.5" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8 }}>
              DECRYPTED LOCALLY
            </motion.text>
          </motion.g>
        )}
      </AnimatePresence>
    </svg>
  );
}
