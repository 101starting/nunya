"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { MaskLines } from "@/components/ui/Reveal";
import { LinkButton } from "@/components/ui/Button";
import { NETWORK_LABEL } from "@/lib/config";
import { EASE_OUT } from "@/lib/motion";

const HeroOrb = dynamic(() => import("./HeroOrb"), { ssr: false, loading: () => null });

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/** Static orb used for reduced motion and devices without WebGL. */
function OrbFallback() {
  return (
    <div className="absolute inset-0 flex items-center justify-center md:justify-end md:pr-[8vw]" aria-hidden>
      <div className="relative aspect-square w-[min(70vw,520px)]">
        <div className="absolute inset-[-20%] rounded-full bg-[radial-gradient(circle,rgba(198,255,74,.18),transparent_60%)]" />
        <div className="absolute inset-[18%] rounded-full bg-[radial-gradient(circle_at_35%_30%,#2a2e28_0%,#0a0b0a_38%,#000_70%)] shadow-[inset_-20px_-30px_60px_rgba(0,0,0,.9),inset_10px_10px_40px_rgba(198,255,74,.08)]" />
        <div className="absolute inset-[2%] rotate-[-24deg] rounded-[50%] border-[1.5px] border-lime/90 [transform:rotate(-24deg)_scaleY(.3)] shadow-[0_0_24px_rgba(198,255,74,.4)]" />
      </div>
    </div>
  );
}

export function Hero() {
  const reduce = useReducedMotion();
  const [gl, setGl] = useState<boolean | null>(null);
  useEffect(() => setGl(hasWebGL()), []);

  const d = reduce ? 0 : 1; // collapse the intro timeline under reduced motion

  return (
    <section id="top" className="relative isolate flex min-h-[100svh] flex-col overflow-hidden" aria-labelledby="hero-title">
      {/* Ambient light fades up out of black */}
      <motion.div
        className="pointer-events-none absolute inset-0 -z-10"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 1.4 * d, ease: "easeOut" }}
      >
        <div className="absolute inset-0 grid-lines [mask-image:radial-gradient(ellipse_70%_60%_at_60%_45%,black,transparent)] opacity-60" />
        <div className="absolute right-[-10%] top-[-10%] h-[80vh] w-[80vh] rounded-full bg-[radial-gradient(circle,rgba(198,255,74,.10),transparent_60%)]" />
        <div className="absolute bottom-[-30%] left-[-10%] h-[70vh] w-[70vh] rounded-full bg-[radial-gradient(circle,rgba(44,90,67,.25),transparent_65%)]" />
      </motion.div>

      {/* The artifact */}
      <motion.div
        className="absolute inset-0 -z-10"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 1.2 * d, delay: 0.25 * d, ease: "easeOut" }}
      >
        {gl === true && !reduce ? <HeroOrb /> : gl !== null ? <OrbFallback /> : null}
      </motion.div>

      <div className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col justify-center px-5 pb-28 pt-32 sm:px-8 md:pt-28">
        <h1 id="hero-title" className="select-none font-semibold leading-[0.84] tracking-[-0.055em]">
          <MaskLines
            immediate
            delay={0.55 * d}
            stagger={0.11 * d}
            lines={[
              <span key="a" className="block text-[clamp(4.6rem,17vw,15.5rem)]">
                NUNYA
              </span>,
              <span key="b" className="block font-accent text-[clamp(3.6rem,13.4vw,12.5rem)] font-bold tracking-[-0.06em] text-lime">
                business.
              </span>,
            ]}
          />
        </h1>

        <div className="mt-10 grid max-w-[560px] gap-8">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9 * d, delay: 0.95 * d, ease: EASE_OUT }}
          >
            <p className="text-balance text-[clamp(1.25rem,2.2vw,1.6rem)] font-medium leading-[1.2] tracking-[-0.025em]">
              Quantum-resistant keys. <span className="text-lime">Private payments.</span>
            </p>
            <p className="mt-3 text-[15px] leading-relaxed text-fog">
              A vault for SOL and USDC secured by hash-based signatures, built to outlast quantum computers. Plus private transfers on Solana, powered by Helius Privacy.
            </p>
          </motion.div>
          <motion.div
            className="flex flex-wrap items-center gap-3"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8 * d, delay: 1.1 * d, ease: EASE_OUT }}
          >
            <LinkButton href="/app/vault" size="lg" className="group">
              Open the quantum vault
              <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </LinkButton>
            <LinkButton href="#send" size="lg" variant="ghost">
              Make it private
            </LinkButton>
          </motion.div>
        </div>
      </div>

      {/* Bottom rail: technical annotations + scroll indicator */}
      <motion.div
        className="absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-[1240px] items-end justify-between px-5 pb-7 sm:px-8"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 1 * d, delay: 1.35 * d }}
      >
        <dl className="hidden gap-8 font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke md:flex">
          <div>
            <dt className="text-ash">Vault</dt>
            <dd className="mt-1 text-lime">Post-quantum</dd>
          </div>
          <div>
            <dt className="text-ash">Signatures</dt>
            <dd className="mt-1 text-fog">Winternitz · SHA-256</dd>
          </div>
          <div>
            <dt className="text-ash">Privacy</dt>
            <dd className="mt-1 text-fog">Groth16</dd>
          </div>
          <div>
            <dt className="text-ash">Network</dt>
            <dd className="mt-1 text-fog">Solana {NETWORK_LABEL}</dd>
          </div>
          <div>
            <dt className="text-ash">Custody</dt>
            <dd className="mt-1 text-fog">Yours</dd>
          </div>
        </dl>
        <a href="#quantum" className="group flex flex-col items-center gap-3 md:items-end" aria-label="Scroll to the quantum vault">
          <span className="font-mono text-[10px] uppercase tracking-[0.24em] text-smoke transition-colors group-hover:text-fog">Scroll</span>
          <span className="relative block h-14 w-px overflow-hidden bg-line-strong">
            <span className="absolute left-[-1.5px] top-0 block h-4 w-[4px] animate-scroll-dot rounded-full bg-lime" />
          </span>
        </a>
      </motion.div>
    </section>
  );
}
