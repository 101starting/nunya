import { ArrowUpRight } from "lucide-react";
import { SectionIndex } from "@/components/ui/Label";
import { MaskLines, Reveal } from "@/components/ui/Reveal";
import { LINKS, PROGRAMS, explorerAddress } from "@/lib/config";

const COLUMNS = [
  {
    h: "You hold",
    items: [
      "Your wallet keys. NUNYA never sees them.",
      "Your shielded keys, derived in this tab from one signature and dropped when you leave.",
      "Every transaction signature. Nothing moves without your wallet's approval.",
    ],
  },
  {
    h: "Helius runs",
    items: [
      "RPC and the Photon indexer, which serve encrypted state they can't decrypt.",
      "The prover, inside an AWS Nitro enclave the SDK attests before sending anything. Requests are encrypted to it.",
      "Gateway access via an API key kept server-side by this app.",
    ],
  },
  {
    h: "The chain shows",
    items: [
      "Deposits and withdrawals, in full.",
      "Sender and recipient of Default Ring transfers.",
      "That an address is registered to receive privately.",
    ],
  },
];

const FINE_PRINT = [
  "Default Ring transfers encrypt the asset and the amount. Sender and recipient stay visible; full anonymity uses a Custom Ring.",
  "Deposits and withdrawals are standard Solana transfers, visible like any other.",
  "Proofs are generated inside Helius's attested Nitro enclave, which the SDK verifies before anything is sent.",
  "The Quantum Vault secures SOL with hash-based one-time signatures, checked on-chain by Solana itself.",
  "Helius publishes audits of the privacy program and circuits by Certora, OtterSec and zkSecurity.",
  "NUNYA is non-custodial. Your keys and your vault phrase never leave your device.",
];

export function Trust() {
  return (
    <section id="trust" className="relative border-t border-line py-28 sm:py-36" aria-labelledby="trust-title">
      <div className="mx-auto max-w-[1240px] px-5 sm:px-8">
        <SectionIndex n="06" title="Infrastructure" />
        <h2 id="trust-title" className="mt-6 text-[clamp(2.4rem,6vw,5.2rem)] font-semibold leading-[0.92] tracking-[-0.05em]">
          <MaskLines lines={["Private doesn't", <span key="b">mean <span className="font-accent font-bold tracking-[-0.05em] text-lime">custodial.</span></span>]} />
        </h2>

        <div className="mt-16 grid gap-px overflow-hidden rounded-[24px] border border-line bg-line md:grid-cols-3">
          {COLUMNS.map((c, i) => (
            <Reveal key={c.h} delay={i * 0.08} className="bg-ink p-6 sm:p-8">
              <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-lime">{c.h}</div>
              <ul className="mt-6 space-y-4">
                {c.items.map((t) => (
                  <li key={t} className="border-t border-line pt-4 text-[15px] leading-relaxed text-fog first:border-t-0 first:pt-0">
                    {t}
                  </li>
                ))}
              </ul>
            </Reveal>
          ))}
        </div>

        <div className="mt-20 grid gap-14 lg:grid-cols-[1.1fr_1fr]">
          <Reveal>
            <h3 className="text-2xl font-semibold tracking-[-0.03em]">Verify, don&apos;t trust.</h3>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-fog">
              The program ids, per Helius&apos;s published address list. Check them on the explorer.
            </p>
            <dl className="mt-8 divide-y divide-line border-y border-line">
              {[
                ["Solana Privacy Program", PROGRAMS.privacy],
                ["User Registry", PROGRAMS.registry],
                ["State Merkle tree", PROGRAMS.tree],
              ].map(([k, v]) => (
                <div key={k} className="flex flex-col gap-1 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="text-sm text-fog">{k}</dt>
                  <dd>
                    <a href={explorerAddress(v)} target="_blank" rel="noreferrer noopener" className="group inline-flex items-center gap-1.5 break-all font-mono text-[12.5px] text-bone hover:text-lime">
                      {v}
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-smoke group-hover:text-lime" />
                    </a>
                  </dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-[13px] leading-relaxed text-smoke">
              Helius publishes audit reports for the Solana Privacy Program and circuits by Certora, OtterSec and zkSecurity,
              plus its trusted-setup records.{" "}
              <a href={LINKS.security} target="_blank" rel="noreferrer noopener" className="text-fog underline decoration-line-strong underline-offset-4 hover:text-bone hover:decoration-lime">
                Read them at the source
              </a>
              .
            </p>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm">
              {[
                ["Helius Privacy docs", LINKS.docs],
                ["Privacy model", LINKS.concepts],
                ["SDK on npm", LINKS.sdk],
              ].map(([l, h]) => (
                <a key={l} href={h} target="_blank" rel="noreferrer noopener" className="group inline-flex items-center gap-1 text-bone hover:text-lime">
                  {l} <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </a>
              ))}
            </div>
          </Reveal>

          <Reveal delay={0.1}>
            <div className="rounded-[24px] border border-line bg-ink-2 p-6 sm:p-8">
              <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-smoke">The short version</div>
              <ol className="mt-6 space-y-4">
                {FINE_PRINT.map((t, i) => (
                  <li key={t} className="grid grid-cols-[28px_1fr] gap-2 text-[15px] leading-relaxed text-fog">
                    <span className="font-mono text-[12px] leading-[1.75rem] text-ash">{String(i + 1).padStart(2, "0")}</span>
                    {t}
                  </li>
                ))}
              </ol>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
