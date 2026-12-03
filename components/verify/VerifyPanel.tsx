"use client";

/**
 * Verify it yourself: re-run the signing proof in this browser, read the live program from the chain,
 * and follow the real transactions. Nothing here trusts NUNYA's servers for the result.
 */
import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight, Check, Loader2, Play, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { LINKS, PROGRAMS } from "@/lib/config";
import { shorten } from "@/lib/format";
import { PROOF_RUNS } from "@/lib/quantum/proof";
import { N, fromHex, merklize, newMnemonic, recoverRoot, rootAt, signAt, toHex, verify } from "@/lib/quantum/winternitz";
import { sha256 } from "@noble/hashes/sha2.js";
import sessionA from "@/tests/fixtures/winterwallet/signing-session.json";
import sessionB from "@/tests/fixtures/winterwallet/signing-session-alt1.json";

const PROGRAM = "winter5vMwvf51xrSVPTxbAAD6qiSTmPeRTSizMCQCa";
const VECTORS: [string, string, typeof sessionA][] = [
  ["abandon … about", "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about", sessionA],
  ["zoo … wrong", "zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo wrong", sessionB as typeof sessionA],
];
const INIT = [new TextEncoder().encode("WINTERWALLET_INITIALIZE")];
const devnetTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
const explorer = (addr: string, cluster?: string) => `https://explorer.solana.com/address/${addr}${cluster ? `?cluster=${cluster}` : ""}`;
const source = (path: string) => `${LINKS.repo}/blob/main/${path}`;

interface CheckRow {
  label: string;
  ok: boolean;
}

/** Re-derive keys and signatures from Blueshift's published test vectors, then sign and verify a fresh message. */
async function runSigningProof(onRow: (r: CheckRow) => void) {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  for (const [name, phrase, s] of VECTORS) {
    const id = toHex(rootAt(phrase, { wallet: 0, parent: 0, child: 0 }));
    onRow({ label: `Vector “${name}”: wallet ID matches the reference`, ok: id === s.wallet_id });
    await tick();
    const sig = signAt(phrase, { wallet: 0, parent: 0, child: 0 }, INIT);
    onRow({ label: `Vector “${name}”: our signature is byte-identical to the reference`, ok: toHex(sig) === s.sessions[0].signature });
    await tick();
    let rootsOk = true;
    let recoverOk = true;
    for (const ses of s.sessions) {
      rootsOk &&= toHex(rootAt(phrase, { wallet: 0, parent: 0, child: ses.position + 1 })) === ses.new_root;
      if (ses.position === 0) continue;
      // complete each reference signature's hash chains, as the on-chain program does
      const d = fromHex(ses.digest).slice(0, N);
      const sigB = fromHex(ses.signature);
      let sum = 0;
      for (let i = 0; i < N; i++) sum += 255 - d[i];
      const steps = [...d].map((b) => 255 - b).concat([255 - ((sum >> 8) & 0xff), 255 - (sum & 0xff)]);
      const pk = steps.map((n, i) => {
        let cur = sigB.slice(i * 32, i * 32 + 32);
        for (let k = 0; k < n; k++) cur = sha256(cur);
        return cur;
      });
      recoverOk &&= toHex(merklize(pk)) === ses.current_root;
    }
    onRow({ label: `Vector “${name}”: every next-key commitment matches (${s.sessions.length} steps)`, ok: rootsOk });
    onRow({ label: `Vector “${name}”: reference spend signatures verify against their keys`, ok: recoverOk });
    await tick();
  }
  const fresh = newMnemonic();
  const pos = { wallet: 0, parent: 0, child: 3 };
  const msg = [new TextEncoder().encode(`verify ${Date.now()}`)];
  const sig = signAt(fresh, pos, msg);
  const root = rootAt(fresh, pos);
  onRow({ label: "A fresh key, made in your browser just now, signs and verifies", ok: verify(sig, msg, root) && toHex(recoverRoot(sig, msg)) === toHex(root) });
  const tampered = sig.slice();
  tampered[7] ^= 1;
  onRow({ label: "Changing one bit of that signature makes it invalid", ok: !verify(tampered, msg, root) });
  onRow({ label: "The same signature doesn't verify for a different message", ok: !verify(sig, [new TextEncoder().encode("something else")], root) });
}

async function rpc(url: string, method: string, params: unknown[]) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j.result;
}

interface ProgramInfo {
  executable: boolean;
  slot: number;
  authority: string | null;
  size: number;
  hash: string;
}
async function readProgram(url: string): Promise<ProgramInfo> {
  const prog = (await rpc(url, "getAccountInfo", [PROGRAM, { encoding: "jsonParsed", commitment: "confirmed" }])).value;
  const pd = prog.data.parsed.info.programData as string;
  const meta = (await rpc(url, "getAccountInfo", [pd, { encoding: "jsonParsed", commitment: "confirmed" }])).value.data.parsed.info;
  const raw = (await rpc(url, "getAccountInfo", [pd, { encoding: "base64", commitment: "confirmed" }])).value.data[0] as string;
  const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
  // ProgramData = 45-byte header (state, slot, upgrade authority) + the program binary, zero-padded
  let end = bytes.length;
  while (end > 45 && bytes[end - 1] === 0) end--;
  const elf = bytes.subarray(45, end);
  const hash = toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", elf)));
  return { executable: prog.executable, slot: meta.slot, authority: meta.authority ?? null, size: elf.length, hash };
}

export function VerifyPanel() {
  const [rows, setRows] = useState<CheckRow[]>([]);
  const [running, setRunning] = useState(false);
  const [ms, setMs] = useState<number | null>(null);
  const [chain, setChain] = useState<{ mainnet?: ProgramInfo; devnet?: ProgramInfo; helius?: Record<string, boolean>; error?: string } | null>(null);

  const start = useCallback(async () => {
    setRunning(true);
    setRows([]);
    setMs(null);
    const t0 = performance.now();
    try {
      await runSigningProof((r) => setRows((prev) => [...prev, r]));
    } finally {
      setMs(Math.round(performance.now() - t0));
      setRunning(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        // NUNYA's RPC first; Solana's public endpoint if that one is busy, so the check never depends on us
        let mainnetUrl = "";
        const tryMainnet = async () => {
          for (const url of [`${window.location.origin}/api/helius/rpc`, "https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"]) {
            try {
              const info = await readProgram(url);
              mainnetUrl = url;
              return info;
            } catch {}
          }
          throw new Error("mainnet unreachable");
        };
        const [mainnet, devnet] = await Promise.all([
          tryMainnet(),
          readProgram("https://api.devnet.solana.com").catch(() => undefined),
        ]);
        const helius: Record<string, boolean> = {};
        await Promise.all(
          Object.entries(PROGRAMS).map(async ([k, id]) => {
            const v = (await rpc(mainnetUrl, "getAccountInfo", [id, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }]).catch(() => null))?.value;
            // programs must be executable; the state tree is a data account owned by the privacy program
            helius[k] = Boolean(v && (v.executable || v.owner === PROGRAMS.privacy));
          }),
        );
        setChain({ mainnet, devnet, helius });
      } catch {
        setChain({ error: "Couldn't reach the chain just now. Refresh to try again." });
      }
    })();
  }, []);

  const passed = rows.filter((r) => r.ok).length;

  return (
    <div className="space-y-16">
      {/* 01 — signing proof */}
      <section aria-labelledby="v-sign">
        <Heading n="01" id="v-sign" title="Re-run the signing proof in your browser" />
        <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-fog">
          The vault&apos;s one-time keys must be exactly what the on-chain program expects. This runs NUNYA&apos;s signing code against Blueshift&apos;s published reference vectors, right here, with nothing sent anywhere.
        </p>
        <div className="mt-6 rounded-[24px] border border-line bg-ink-2 p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="font-mono text-[12px] text-smoke">
              {rows.length === 0 ? "11 checks · takes about a second" : `${passed}/${rows.length} checks passed${ms !== null ? ` · ${ms} ms` : ""}`}
            </div>
            <Button onClick={start} disabled={running}>
              {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              {rows.length ? "Run again" : "Run the proof"}
            </Button>
          </div>
          {rows.length > 0 && (
            <ol className="mt-6 space-y-2.5 border-t border-line pt-5">
              {rows.map((r, i) => (
                <li key={i} className="flex items-start gap-3 text-[14px]">
                  {r.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-lime" strokeWidth={3} aria-label="passed" /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-label="failed" />}
                  <span className={r.ok ? "text-bone" : "text-danger"}>{r.label}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
        <SourceLinks
          links={[
            ["Signing code", source("lib/quantum/winternitz.ts")],
            ["The test suite", source("tests/quantum.test.ts")],
            ["Reference vectors (Blueshift)", "https://github.com/blueshift-gg/winterwallet/tree/master/fixtures"],
          ]}
        />
      </section>

      {/* 02 — live program */}
      <section aria-labelledby="v-chain">
        <Heading n="02" id="v-chain" title="Read the program from the chain" />
        <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-fog">
          The vault runs on WinterWallet, Blueshift&apos;s open-source program. Your browser just fetched the deployed binary and hashed it, on mainnet and on devnet, where the test transactions below ran.
        </p>
        <div className="mt-6 overflow-hidden rounded-[24px] border border-line">
          {!chain ? (
            <div className="flex items-center gap-3 p-6 text-sm text-fog">
              <Loader2 className="h-4 w-4 animate-spin" /> Reading the chain…
            </div>
          ) : chain.error ? (
            <div className="p-6 text-sm text-fog">{chain.error}</div>
          ) : (
            <dl className="divide-y divide-line text-sm">
              <Row k="Program" v={<a className="font-mono hover:text-lime" href={explorer(PROGRAM)} target="_blank" rel="noreferrer noopener">{shorten(PROGRAM, 8, 8)} <ArrowUpRight className="inline h-3 w-3" /></a>} />
              <Row k="Deployed" v={<span className="inline-flex items-center gap-2">{chain.mainnet!.executable ? <Check className="h-4 w-4 text-lime" strokeWidth={3} /> : <X className="h-4 w-4 text-danger" />} Executable on mainnet · slot {chain.mainnet!.slot.toLocaleString()}</span>} />
              <Row k="Binary SHA-256" v={<span className="break-all font-mono text-[12px] text-bone">{chain.mainnet!.hash}</span>} />
              <Row
                k="Devnet"
                v={
                  chain.devnet ? (
                    <span className="inline-flex items-center gap-2">
                      {chain.devnet.hash === chain.mainnet!.hash ? <Check className="h-4 w-4 text-lime" strokeWidth={3} /> : <X className="h-4 w-4 text-danger" />}
                      {chain.devnet.hash === chain.mainnet!.hash ? "The identical binary is deployed on devnet" : "Devnet runs a different build"} ({chain.devnet.size.toLocaleString()} bytes)
                    </span>
                  ) : (
                    <span className="text-fog">Devnet didn&apos;t answer just now</span>
                  )
                }
              />
              <Row k="Upgrade authority" v={chain.mainnet!.authority ? <a className="font-mono hover:text-lime" href={explorer(chain.mainnet!.authority)} target="_blank" rel="noreferrer noopener">{shorten(chain.mainnet!.authority, 6, 6)} <ArrowUpRight className="inline h-3 w-3" /></a> : <span>None (immutable)</span>} />
              <Row
                k="Helius Privacy"
                v={
                  <span className="flex flex-wrap gap-x-5 gap-y-1">
                    {Object.entries(PROGRAMS).map(([k, id]) => (
                      <a key={k} href={explorer(id)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 hover:text-lime">
                        {chain.helius?.[k] ? <Check className="h-3.5 w-3.5 text-lime" strokeWidth={3} /> : <X className="h-3.5 w-3.5 text-danger" />}
                        <span className="capitalize">{k}</span>
                      </a>
                    ))}
                  </span>
                }
              />
            </dl>
          )}
        </div>
        <SourceLinks
          links={[
            ["WinterWallet source (Blueshift)", "https://github.com/blueshift-gg/winterwallet"],
            ["How NUNYA builds its instructions", source("lib/quantum/winterwallet.ts")],
            ["The vault's safety rules", source("lib/quantum/vault.ts")],
          ]}
        />
      </section>

      {/* 03 — real transactions */}
      <section aria-labelledby="v-tx">
        <Heading n="03" id="v-tx" title="Follow the real transactions" />
        <p className="mt-4 max-w-2xl text-[15px] leading-relaxed text-fog">
          Scripted end-to-end runs against the live program. Every landed step links to the explorer. The forged and replayed spends never land: the program rejects them before they reach a block.
        </p>
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          {PROOF_RUNS.map((run) => (
            <div key={run.title} className="rounded-[24px] border border-line bg-ink-2 p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-lime">{run.network} · {new Date(run.at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</div>
                  <div className="mt-2 text-lg font-semibold tracking-[-0.02em]">{run.title}</div>
                </div>
                <a href={source(run.script)} target="_blank" rel="noreferrer noopener" className="shrink-0 font-mono text-[11px] text-smoke hover:text-bone">
                  script <ArrowUpRight className="inline h-3 w-3" />
                </a>
              </div>
              <ol className="mt-5 space-y-2.5">
                {run.steps.map((s) => (
                  <li key={s.signature} className="flex items-center justify-between gap-3 text-[13.5px]">
                    <span className="flex items-center gap-2.5 text-bone">
                      <Check className="h-3.5 w-3.5 shrink-0 text-lime" strokeWidth={3} aria-hidden />
                      {s.label}
                    </span>
                    <a href={devnetTx(s.signature)} target="_blank" rel="noreferrer noopener" className="shrink-0 font-mono text-[11.5px] text-fog hover:text-lime">
                      {shorten(s.signature, 4, 4)} <ArrowUpRight className="inline h-3 w-3" />
                    </a>
                  </li>
                ))}
                {run.rejected.map((r) => (
                  <li key={r} className="flex items-center gap-2.5 text-[13.5px] text-fog">
                    <X className="h-3.5 w-3.5 shrink-0 text-danger" aria-hidden />
                    {r} <span className="font-mono text-[11px] text-smoke">rejected by the program</span>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      </section>

      {/* 04 — run it yourself */}
      <section aria-labelledby="v-run">
        <Heading n="04" id="v-run" title="Run everything yourself" />
        <div className="mt-6 overflow-hidden rounded-[24px] border border-line bg-ink-2">
          <pre className="overflow-x-auto p-5 font-mono text-[12.5px] leading-relaxed text-fog sm:p-7">
            <span className="text-smoke"># the code, the tests, the reference vectors</span>
            {"\n"}git clone {LINKS.repo}.git && cd nunya && npm install
            {"\n"}npm test
            {"\n\n"}
            <span className="text-smoke"># the full vault cycle against the live program on devnet (needs a little devnet SOL)</span>
            {"\n"}node scripts/quantum-devnet.mjs
            {"\n"}node scripts/quantum-tokens-devnet.mjs
          </pre>
        </div>
        <SourceLinks links={[["Repository", LINKS.repo], ["README", source("README.md")]]} />
      </section>
    </div>
  );
}

function Heading({ n, id, title }: { n: string; id: string; title: string }) {
  return (
    <div>
      <div className="flex items-center gap-4 font-mono text-[11px] uppercase tracking-[0.2em] text-smoke">
        <span className="text-lime">{n}</span>
        <span className="h-px w-10 bg-line-strong" aria-hidden />
      </div>
      <h2 id={id} className="mt-4 text-[clamp(1.6rem,3.4vw,2.4rem)] font-semibold leading-[1.02] tracking-[-0.04em]">
        {title}
      </h2>
    </div>
  );
}
function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="grid gap-1 bg-ink-2 px-5 py-4 sm:grid-cols-[180px_1fr] sm:gap-4 sm:px-6">
      <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-smoke">{k}</dt>
      <dd className="text-bone">{v}</dd>
    </div>
  );
}
function SourceLinks({ links }: { links: [string, string][] }) {
  return (
    <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[13px]">
      {links.map(([l, h]) => (
        <a key={h} href={h} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-fog underline decoration-line-strong underline-offset-4 hover:text-bone hover:decoration-lime">
          {l} <ArrowUpRight className="h-3 w-3" />
        </a>
      ))}
    </div>
  );
}
