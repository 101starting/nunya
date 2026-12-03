"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useMotionValueEvent, useScroll, useTransform, useReducedMotion, AnimatePresence } from "motion/react";
import { SectionIndex } from "@/components/ui/Label";
import { EASE_OUT } from "@/lib/motion";

/**
 * Scroll-driven: a noisy public transaction graph collapses into a calm
 * shielded pool. The private phase shows exactly what the Default Ring hides
 * (asset, amount) and what it doesn't (sender, recipient). The Custom Ring
 * toggle shows the stronger, separately-deployed anonymity mode.
 */

type Node = { hx: number; hy: number; rx: number; label: string; seed: number; you: boolean };
type Edge = { a: number; b: number; amt: string };

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function build(count: number) {
  const r = rng(42);
  const addr = () => {
    let a = "";
    for (let i = 0; i < 4; i++) a += B58[Math.floor(r() * 58)];
    a += "…";
    for (let i = 0; i < 4; i++) a += B58[Math.floor(r() * 58)];
    return a;
  };
  const nodes: Node[] = Array.from({ length: count }, (_, i) => {
    const ang = r() * Math.PI * 2;
    const rad = Math.pow(r(), 0.6);
    return { hx: Math.cos(ang) * rad, hy: Math.sin(ang) * rad * 0.8, rx: i / count, label: addr(), seed: r() * 1000, you: i === 0 };
  });
  nodes[0].hx = -0.05;
  nodes[0].hy = 0.02;
  const edges: Edge[] = [];
  const amts = ["4.20 SOL", "1,250 USDC", "69 SOL", "0.5 SOL", "12,000 USDC", "3.1 SOL", "880 JUP", "25 SOL"];
  for (let i = 0; i < count; i++) {
    const d = nodes
      .map((n, j) => ({ j, d: (n.hx - nodes[i].hx) ** 2 + (n.hy - nodes[i].hy) ** 2 }))
      .filter((x) => x.j !== i)
      .sort((a, b) => a.d - b.d);
    const k = i === 0 ? 7 : 1 + Math.floor(r() * 2);
    for (let m = 0; m < k; m++) {
      const j = d[m].j;
      if (!edges.some((e) => (e.a === i && e.b === j) || (e.a === j && e.b === i))) edges.push({ a: i, b: j, amt: amts[Math.floor(r() * amts.length)] });
    }
  }
  return { nodes, edges };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

export function PrivacyVisualization() {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const progress = useRef(0);
  const anonRef = useRef(false);
  const [anon, setAnon] = useState(false);
  const [phase, setPhase] = useState<"public" | "between" | "private">("public");
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: section, offset: ["start start", "end end"] });

  useMotionValueEvent(scrollYProgress, "change", (v) => {
    progress.current = v;
    setPhase(v < 0.4 ? "public" : v < 0.6 ? "between" : "private");
  });
  anonRef.current = anon;

  const barScale = useTransform(scrollYProgress, [0, 1], [0, 1]);

  useEffect(() => {
    const cv = canvas.current!;
    const ctx = cv.getContext("2d")!;
    let raf = 0;
    let visible = false;
    let w = 0,
      h = 0,
      dpr = 1;
    const mobile = window.innerWidth < 768;
    const { nodes, edges } = build(mobile ? 38 : 64);
    const t0 = performance.now();
    let anonMix = 0;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = cv.clientWidth;
      h = cv.clientHeight;
      cv.width = w * dpr;
      cv.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);

    const draw = (now: number) => {
      const t = reduce ? 0 : (now - t0) / 1000;
      const p = progress.current;
      const morph = smooth(0.36, 0.62, p);
      const noise = 1 - smooth(0.3, 0.5, p);
      anonMix += ((anonRef.current ? 1 : 0) - anonMix) * 0.08;

      ctx.clearRect(0, 0, w, h);
      const cx = mobile ? w * 0.5 : w * 0.64;
      const cy = mobile ? h * 0.56 : h * 0.52;
      const span = Math.min(w * (mobile ? 0.46 : 0.32), h * 0.4);
      const ringR = span * 0.78;
      const rot = t * 0.05;

      const pos = nodes.map((n, i) => {
        const jx = Math.sin(t * 1.7 + n.seed) * 3 * noise;
        const jy = Math.cos(t * 1.3 + n.seed) * 3 * noise;
        const gx = cx + n.hx * span * 1.25 + jx;
        const gy = cy + n.hy * span * 1.25 + jy;
        const a = n.rx * Math.PI * 2 + rot;
        const rx = cx + Math.cos(a) * ringR;
        const ry = cy + Math.sin(a) * ringR * 0.92;
        return { x: gx + (rx - gx) * morph, y: gy + (ry - gy) * morph, i };
      });

      // Pool glow
      if (morph > 0) {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, ringR * 1.1);
        g.addColorStop(0, `rgba(198,255,74,${0.09 * morph})`);
        g.addColorStop(1, "rgba(198,255,74,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }

      // Public edges
      const edgeAlpha = 1 - smooth(0.4, 0.58, p);
      if (edgeAlpha > 0.01) {
        for (let k = 0; k < edges.length; k++) {
          const e = edges[k];
          const A = pos[e.a],
            Bp = pos[e.b];
          const isYou = e.a === 0 || e.b === 0;
          ctx.strokeStyle = isYou ? `rgba(198,255,74,${0.55 * edgeAlpha})` : `rgba(236,239,232,${0.12 * edgeAlpha})`;
          ctx.lineWidth = isYou ? 1.1 : 0.8;
          ctx.beginPath();
          ctx.moveTo(A.x, A.y);
          ctx.lineTo(Bp.x, Bp.y);
          ctx.stroke();
          // traveling pulses
          const sp = 0.25 + (k % 5) * 0.06;
          const f = (t * sp + k * 0.137) % 1;
          const px = A.x + (Bp.x - A.x) * f,
            py = A.y + (Bp.y - A.y) * f;
          ctx.fillStyle = isYou ? `rgba(198,255,74,${0.9 * edgeAlpha})` : `rgba(236,239,232,${0.5 * edgeAlpha})`;
          ctx.beginPath();
          ctx.arc(px, py, isYou ? 2 : 1.3, 0, Math.PI * 2);
          ctx.fill();
          // amount tags flicker on a few edges
          if (!mobile && (k % 6 === 0 || isYou) && Math.sin(t * 0.8 + k) > 0.2) {
            ctx.font = "10px ui-monospace, monospace";
            ctx.fillStyle = isYou ? `rgba(198,255,74,${0.85 * edgeAlpha})` : `rgba(163,168,160,${0.55 * edgeAlpha})`;
            ctx.fillText(e.amt, (A.x + Bp.x) / 2 + 5, (A.y + Bp.y) / 2 - 5);
          }
        }
      }

      // Nodes
      for (const q of pos) {
        const n = nodes[q.i];
        const you = n.you;
        ctx.beginPath();
        ctx.arc(q.x, q.y, you ? 4.5 : 2.4 + noise * 0.6, 0, Math.PI * 2);
        ctx.fillStyle = you ? `rgba(198,255,74,${1 - morph * 0.6})` : `rgba(236,239,232,${0.75 - morph * 0.45})`;
        ctx.fill();
        if (noise > 0.05 && !mobile && (you || q.i % 4 === 1)) {
          ctx.font = `${you ? 11 : 10}px ui-monospace, monospace`;
          ctx.fillStyle = you ? `rgba(198,255,74,${noise})` : `rgba(163,168,160,${0.5 * noise})`;
          ctx.fillText(you ? "you · " + n.label : n.label, q.x + 8, q.y + 3);
        }
      }

      // Private phase: pool + one confidential transfer
      if (morph > 0.02) {
        const m = morph;
        ctx.strokeStyle = `rgba(198,255,74,${0.85 * m})`;
        ctx.lineWidth = 1.4;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-0.38);
        ctx.beginPath();
        ctx.ellipse(0, 0, span * 0.42, span * 0.12, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        ctx.beginPath();
        ctx.arc(cx, cy, span * 0.24, 0, Math.PI * 2);
        const og = ctx.createRadialGradient(cx - span * 0.08, cy - span * 0.08, 0, cx, cy, span * 0.24);
        og.addColorStop(0, `rgba(40,46,38,${m})`);
        og.addColorStop(1, `rgba(4,5,4,${m})`);
        ctx.fillStyle = og;
        ctx.fill();
        ctx.strokeStyle = `rgba(255,255,255,${0.12 * m})`;
        ctx.lineWidth = 1;
        ctx.stroke();

        const sA = pos[Math.floor(nodes.length * 0.62)];
        const rB = pos[Math.floor(nodes.length * 0.12)];
        const cyc = reduce ? 0.5 : (t * 0.22) % 1;
        const visLines = 1 - anonMix;
        // sender → pool, pool → recipient
        ctx.setLineDash([3, 5]);
        ctx.strokeStyle = `rgba(236,239,232,${0.35 * m * visLines})`;
        ctx.beginPath();
        ctx.moveTo(sA.x, sA.y);
        ctx.lineTo(cx, cy);
        ctx.moveTo(cx, cy);
        ctx.lineTo(rB.x, rB.y);
        ctx.stroke();
        ctx.setLineDash([]);
        const inLeg = cyc < 0.5;
        const f = inLeg ? cyc / 0.5 : (cyc - 0.5) / 0.5;
        const from = inLeg ? sA : { x: cx, y: cy };
        const to = inLeg ? { x: cx, y: cy } : rB;
        const px = from.x + (to.x - from.x) * f;
        const py = from.y + (to.y - from.y) * f;
        ctx.fillStyle = `rgba(198,255,74,${m})`;
        ctx.beginPath();
        ctx.arc(px, py, 3.4, 0, Math.PI * 2);
        ctx.fill();
        // redacted payload tag
        ctx.fillStyle = `rgba(198,255,74,${0.75 * m})`;
        ctx.fillRect(px + 9, py - 12, 34, 6);
        ctx.fillRect(px + 9, py - 3, 22, 6);

        const tag = (x: number, y: number, text: string) => {
          ctx.font = "11px ui-monospace, monospace";
          if (anonMix > 0.5) {
            ctx.fillStyle = `rgba(198,255,74,${0.7 * m})`;
            ctx.fillRect(x + 10, y - 8, 64, 8);
          } else {
            ctx.fillStyle = `rgba(236,239,232,${0.85 * m})`;
            ctx.fillText(text, x + 10, y);
          }
        };
        ctx.beginPath();
        ctx.arc(sA.x, sA.y, 5, 0, Math.PI * 2);
        ctx.arc(rB.x, rB.y, 5, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(236,239,232,${m})`;
        ctx.fill();
        tag(sA.x, sA.y + 4, "sender " + nodes[sA.i].label);
        tag(rB.x, rB.y + 4, "recipient " + nodes[rB.i].label);
      }

      if (visible && !reduce) raf = requestAnimationFrame(draw);
    };

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible) raf = requestAnimationFrame(draw);
    });
    io.observe(cv);
    // Under reduced motion we redraw on scroll only.
    const unsub = reduce ? scrollYProgress.on("change", () => requestAnimationFrame(draw)) : () => {};
    const anonTick = reduce ? setInterval(() => requestAnimationFrame(draw), 120) : undefined;
    requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      unsub();
      if (anonTick) clearInterval(anonTick);
    };
  }, [reduce, scrollYProgress]);

  const visible = phase === "private"
    ? anon
      ? { from: false, to: false, asset: false, amount: false }
      : { from: true, to: true, asset: false, amount: false }
    : { from: true, to: true, asset: true, amount: true };

  return (
    <section ref={section} id="memory" className="relative h-[320vh]" aria-labelledby="memory-title">
      <div className="sticky top-0 h-[100svh] overflow-hidden">
        <div className="absolute inset-0 grid-lines opacity-40 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" aria-hidden />
        <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-hidden />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[52%] bg-gradient-to-t from-ink via-ink/85 to-transparent md:hidden" aria-hidden />
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[38%] bg-gradient-to-b from-ink via-ink/70 to-transparent md:hidden" aria-hidden />

        <div className="relative mx-auto flex h-full max-w-[1240px] flex-col justify-between px-5 pb-10 pt-28 sm:px-8">
          <div className="max-w-[520px]">
            <SectionIndex n="04" title="Why bother" />
            <h2 id="memory-title" className="mt-6 text-[clamp(2.4rem,5.6vw,4.8rem)] font-semibold leading-[0.92] tracking-[-0.05em]">
              The blockchain
              <br />
              has a <span className="font-accent font-bold tracking-[-0.05em] text-lime">memory.</span>
            </h2>
            <p className="mt-5 max-w-sm text-[15px] leading-relaxed text-fog">Every transaction tells a story. Not everyone needs to read yours.</p>
          </div>

          <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="max-w-[440px]">
              <AnimatePresence mode="wait">
                <motion.div key={phase === "private" ? "priv" : "pub"} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.5, ease: EASE_OUT }}>
                  {phase !== "private" ? (
                    <>
                      <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-fog">Public ledger</div>
                      <p className="mt-2 text-xl font-medium leading-snug tracking-[-0.02em] sm:text-2xl">
                        Follow one wallet and you can map its whole business: who it pays, how much, how often.
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-lime">{anon ? "Custom Ring · anonymous" : "Default Ring · confidential"}</div>
                      <p className="mt-2 text-xl font-medium leading-snug tracking-[-0.02em] sm:text-2xl">
                        {anon
                          ? "Inside a Custom Ring, sender and recipient are hidden too. A relayer submits; the ring itself stays public."
                          : "Same chain, less gossip. Asset and amount are encrypted and proven with zero knowledge. Who paid whom stays visible."}
                      </p>
                      <div className="mt-4 inline-flex rounded-full border border-line bg-ink/80 p-1 backdrop-blur" role="radiogroup" aria-label="Ring type">
                        {[
                          { v: false, l: "Default Ring" },
                          { v: true, l: "Custom Ring" },
                        ].map((o) => (
                          <button key={o.l} role="radio" aria-checked={anon === o.v} onClick={() => setAnon(o.v)} className={`relative rounded-full px-3.5 py-1.5 text-[12px] transition-colors ${anon === o.v ? "text-ink" : "text-fog hover:text-bone"}`}>
                            {anon === o.v && <motion.span layoutId="ring-pill" className="absolute inset-0 rounded-full bg-lime" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                            <span className="relative">{o.l}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </motion.div>
              </AnimatePresence>
            </div>

            <div className="w-full max-w-[280px] rounded-2xl border border-line bg-ink/80 p-4 backdrop-blur-md">
              <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.18em] text-smoke">
                <span>Observer sees</span>
                <span>{phase === "private" ? "after" : "before"}</span>
              </div>
              <ul className="mt-3 space-y-1.5 font-mono text-[12px]">
                {(["from", "to", "asset", "amount"] as const).map((k) => (
                  <li key={k} className="flex items-center justify-between">
                    <span className="text-smoke">{k}</span>
                    <span className="relative h-4 w-28 text-right">
                      <AnimatePresence mode="wait" initial={false}>
                        {visible[k] ? (
                          <motion.span key="v" className="absolute right-0 text-bone" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                            {k === "amount" ? "69 SOL" : k === "asset" ? "SOL" : k === "from" ? "you · 7xKX…" : "9fQe…Lm2P"}
                          </motion.span>
                        ) : (
                          <motion.span key="h" className="absolute right-0 top-[3px] block h-[9px] rounded-[2px] redacted" initial={{ width: 0 }} animate={{ width: 72 }} exit={{ width: 0 }} transition={{ duration: 0.4, ease: EASE_OUT }} />
                        )}
                      </AnimatePresence>
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 h-px w-full overflow-hidden bg-line">
                <motion.div className="h-full origin-left bg-lime" style={{ scaleX: barScale }} />
              </div>
              <p className="mt-3 text-[10.5px] leading-relaxed text-ash">Illustrative addresses and amounts.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
