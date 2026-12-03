"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDownLeft, ArrowDownToLine, ArrowUpRight, ChevronDown, Download, EyeOff, KeyRound, Link2, Repeat, Users, Wallet as WalletIcon } from "lucide-react";
import { useWallet } from "@/components/providers/WalletProvider";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { RevealMatrix } from "@/components/app/PrivacyModeSelector";
import { TokenGlyph } from "@/components/app/inputs";
import { Button } from "@/components/ui/Button";
import { MergeControl } from "./MergeControl";
import { KIND_REVEALS } from "@/lib/privacy/modes";
import type { HistoryRow } from "@/lib/privacy/engine";
import { downloadText, toCsv } from "@/lib/payroll";
import { explorerTx, NETWORK_LABEL } from "@/lib/config";
import { formatUnits, shorten } from "@/lib/format";
import { EASE_OUT } from "@/lib/motion";

type Filter = "all" | "in" | "out";

function describe(r: HistoryRow) {
  switch (r.kind) {
    case "deposit":
      return { label: "Funded", sign: "+", icon: ArrowDownToLine };
    case "privateTransfer":
      return r.direction === "inbound"
        ? { label: "Received privately", sign: "+", icon: ArrowDownLeft }
        : r.direction === "outbound"
          ? { label: "Sent privately", sign: "−", icon: ArrowUpRight }
          : { label: "Moved to self", sign: "", icon: Repeat };
    case "publicWithdrawal":
      return { label: "Withdrew publicly", sign: "−", icon: ArrowUpRight };
    case "split":
      return { label: "Split notes", sign: "", icon: Repeat };
    case "merge":
      return { label: "Merged notes", sign: "", icon: Repeat };
    default:
      return { label: "Entered a ring", sign: "", icon: Repeat };
  }
}

const isIn = (r: HistoryRow) => r.kind === "deposit" || r.direction === "inbound";
const isOut = (r: HistoryRow) => r.direction === "outbound" || r.kind === "publicWithdrawal";

export function Overview() {
  const wallet = useWallet();
  const p = usePrivacy();
  const [filter, setFilter] = useState<Filter>("all");
  const [mint, setMint] = useState<string>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [times, setTimes] = useState<Record<string, number | null>>({});

  const rows = useMemo(
    () => p.history.filter((r) => (filter === "in" ? isIn(r) : filter === "out" ? isOut(r) : true)).filter((r) => mint === "all" || r.mint === mint),
    [p.history, filter, mint],
  );

  // Block times for the visible rows (first 60), fetched lazily and cached by the engine.
  useEffect(() => {
    let alive = true;
    const slots = [...new Set(rows.slice(0, 60).map((r) => r.slot.toString()))].filter((s) => !(s in times));
    if (!slots.length) return;
    (async () => {
      for (const s of slots) {
        const t = await p.blockTime(BigInt(s));
        if (!alive) return;
        setTimes((m) => ({ ...m, [s]: t }));
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);

  const assetsInHistory = useMemo(() => [...new Map(p.history.map((r) => [r.mint, r.symbol])).entries()], [p.history]);

  const exportCsv = () => {
    const out: (string | number)[][] = [["date_utc", "activity", "direction", "asset", "mint", "amount", "visible_to_chain", "signature", "slot", "explorer"]];
    for (const r of rows) {
      const t = times[r.slot.toString()];
      const v = KIND_REVEALS[r.kind];
      const visible = v ? (Object.entries(v).filter(([, x]) => x === "public").map(([k]) => k).join(" ") || "none") : "";
      out.push([t ? new Date(t * 1000).toISOString() : "", describe(r).label, r.direction, r.symbol, r.mint, formatUnits(r.amount, r.decimals, r.decimals).replace(/,/g, ""), visible, r.signature, r.slot.toString(), explorerTx(r.signature)]);
    }
    downloadText(`nunya-private-history-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(out));
  };

  /* Empty / gated states */
  if (wallet.status !== "connected") {
    return (
      <Gate icon={<WalletIcon className="h-5 w-5" />} title="Connect to see what only you can see." body="Your private balance and history are decrypted here, in this tab, with keys derived from your wallet.">
        <Button onClick={wallet.openModal}>Connect wallet</Button>
      </Gate>
    );
  }

  return (
    <div className="space-y-10">
      {/* Balances */}
      <section aria-label="Balances" className="grid gap-px overflow-hidden rounded-[24px] border border-line bg-line sm:grid-cols-2 xl:grid-cols-4">
        {p.status === "ready" ? (
          p.balances.map((b, i) => (
            <motion.div key={b.mint} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, duration: 0.6, ease: EASE_OUT }} className="relative bg-ink-2 p-6">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Private · {b.symbol}</span>
                <TokenGlyph symbol={b.symbol} />
              </div>
              <div className="mt-4 text-[clamp(2rem,3.2vw,2.75rem)] font-semibold leading-none tracking-[-0.05em] tabular">{formatUnits(b.amount, b.decimals, 4)}</div>
              <div className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-lime">
                <EyeOff className="h-3 w-3" /> encrypted onchain
              </div>
              <MergeControl balance={b} />
            </motion.div>
          ))
        ) : (
          <div className="bg-ink-2 p-6 sm:col-span-2">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Private balance</span>
            <div className="mt-4 h-9 w-48 rounded-sm redacted" aria-label="Locked" />
            <div className="mt-2 font-mono text-[11px] text-smoke">{p.status === "unconfigured" ? "Unavailable right now" : "Locked — unlock to decrypt"}</div>
          </div>
        )}
        <div className="bg-ink-2 p-6">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Public · SOL</span>
          <div className="mt-4 text-[clamp(2rem,3.2vw,2.75rem)] font-semibold leading-none tracking-[-0.05em] text-fog tabular">{p.publicSol === null ? "—" : formatUnits(p.publicSol, 9, 4)}</div>
          <div className="mt-2 font-mono text-[11px] text-smoke">visible to everyone</div>
        </div>
        <div className="bg-ink-2 p-6">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Private receiving</span>
          <div className={`mt-4 text-2xl font-semibold tracking-[-0.03em] ${p.registered ? "text-lime" : "text-bone"}`}>{p.registered === null ? "—" : p.registered ? "Registered" : "Not registered"}</div>
          <div className="mt-2 font-mono text-[11px] text-smoke">
            {p.registered === false ? (
              <Link href="/app/receive" className="text-fog underline decoration-line-strong underline-offset-4 hover:text-bone">
                Register to receive confidentially
              </Link>
            ) : (
              shorten(wallet.address ?? "", 6, 6)
            )}
          </div>
        </div>
      </section>

      {/* Quick actions */}
      <nav aria-label="Quick actions" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          { href: "/app/send", label: "Send", hint: "private → anyone", icon: ArrowUpRight },
          { href: "/app/fund", label: "Fund", hint: "public → private", icon: ArrowDownToLine },
          { href: "/app/request", label: "Request", hint: "pay-me link", icon: Link2 },
          { href: "/app/payroll", label: "Payroll", hint: "batch send", icon: Users },
        ].map((a, i) => (
          <motion.div key={a.href} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.05, duration: 0.5, ease: EASE_OUT }}>
            <Link href={a.href} className="group flex items-center justify-between rounded-2xl border border-line bg-white/[0.015] px-4 py-4 transition-colors hover:border-lime/30 hover:bg-lime/[0.03]">
              <span>
                <span className="block text-[15px] font-medium">{a.label}</span>
                <span className="block font-mono text-[10.5px] text-smoke">{a.hint}</span>
              </span>
              <a.icon className="h-4 w-4 text-smoke transition-colors group-hover:text-lime" aria-hidden />
            </Link>
          </motion.div>
        ))}
      </nav>

      {/* Activity */}
      <section aria-labelledby="activity-title">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h2 id="activity-title" className="text-2xl font-semibold tracking-[-0.03em]">
              Private activity
            </h2>
            <p className="mt-1 text-sm text-fog">Rebuilt from the indexer and decrypted in this tab every session. Nothing is stored.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-full border border-line p-1" role="radiogroup" aria-label="Direction">
              {(["all", "in", "out"] as Filter[]).map((f) => (
                <button key={f} role="radio" aria-checked={filter === f} onClick={() => setFilter(f)} className={`relative rounded-full px-3 py-1.5 text-[13px] capitalize transition-colors ${filter === f ? "text-ink" : "text-fog hover:text-bone"}`}>
                  {filter === f && <motion.span layoutId="act-filter" className="absolute inset-0 rounded-full bg-lime" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                  <span className="relative">{f === "all" ? "All" : f === "in" ? "In" : "Out"}</span>
                </button>
              ))}
            </div>
            {assetsInHistory.length > 1 && (
              <select value={mint} onChange={(e) => setMint(e.target.value)} aria-label="Asset" className="h-9 rounded-full border border-line bg-ink px-3 text-[13px] text-fog focus:border-lime/50 focus:outline-none">
                <option value="all">All assets</option>
                {assetsInHistory.map(([m, s]) => (
                  <option key={m} value={m}>
                    {s}
                  </option>
                ))}
              </select>
            )}
            <button onClick={exportCsv} disabled={!rows.length} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] text-fog hover:border-line-strong hover:text-bone disabled:opacity-40">
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          </div>
        </div>

        <div className="mt-6 overflow-hidden rounded-[20px] border border-line">
          {p.status !== "ready" ? (
            <Gate
              compact
              icon={<KeyRound className="h-5 w-5" />}
              title={p.status === "unconfigured" ? "History is unavailable right now." : "Unlock to decrypt your history."}
              body={p.status === "unconfigured" ? "Try again shortly." : "One message signature. No transaction, no fee."}
            >
              {(p.status === "locked" || p.status === "unlocking") && (
                <Button onClick={() => p.unlock().catch(() => {})} disabled={p.status === "unlocking"}>
                  {p.status === "unlocking" ? "Check wallet…" : "Unlock"}
                </Button>
              )}
            </Gate>
          ) : rows.length === 0 ? (
            <Gate compact icon={<EyeOff className="h-5 w-5" />} title={p.history.length ? "Nothing matches that filter." : "No private activity yet."} body={p.history.length ? "Try All." : "Fund your private balance to get started — or share a pay-me link and let it come to you."}>
              {!p.history.length && (
                <div className="flex gap-2">
                  <Link href="/app/fund" className="inline-flex h-11 items-center rounded-full bg-lime px-5 text-sm font-medium text-ink">
                    Fund
                  </Link>
                  <Link href="/app/request" className="inline-flex h-11 items-center rounded-full border border-line-strong px-5 text-sm">
                    Make a pay-me link
                  </Link>
                </div>
              )}
            </Gate>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-ink-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-smoke">
                <tr>
                  <th className="px-5 py-3 font-normal">Activity</th>
                  <th className="hidden px-5 py-3 font-normal md:table-cell">When</th>
                  <th className="px-5 py-3 text-right font-normal">Amount</th>
                  <th className="hidden px-5 py-3 font-normal lg:table-cell">Chain sees</th>
                  <th className="w-10 px-3 py-3" aria-label="Details" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => {
                  const d = describe(r);
                  const t = times[r.slot.toString()];
                  const v = KIND_REVEALS[r.kind];
                  const hiddenAmount = v?.amount === "hidden";
                  const expanded = open === r.id;
                  return (
                    <Fragment key={r.id}>
                      <tr className="cursor-pointer transition-colors hover:bg-white/[0.02]" onClick={() => setOpen(expanded ? null : r.id)}>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-3">
                            <span className={`flex h-8 w-8 items-center justify-center rounded-full border ${d.sign === "+" ? "border-lime/30 text-lime" : "border-line text-fog"}`}>
                              <d.icon className="h-3.5 w-3.5" aria-hidden />
                            </span>
                            <div>
                              <div className="text-[14px]">{d.label}</div>
                              <div className="font-mono text-[11px] text-smoke md:hidden">{t ? new Date(t * 1000).toLocaleString() : `slot ${r.slot}`}</div>
                            </div>
                          </div>
                        </td>
                        <td className="hidden px-5 py-3.5 font-mono text-[12px] text-fog md:table-cell">{t ? new Date(t * 1000).toLocaleString() : t === null ? `slot ${r.slot}` : "…"}</td>
                        <td className={`px-5 py-3.5 text-right font-mono text-[13.5px] tabular ${d.sign === "+" ? "text-lime" : "text-bone"}`}>
                          {d.sign}
                          {formatUnits(r.amount, r.decimals, r.decimals)} <span className="text-smoke">{r.symbol}</span>
                        </td>
                        <td className="hidden px-5 py-3.5 lg:table-cell">
                          {hiddenAmount ? (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-lime/30 px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-lime">
                              <EyeOff className="h-3 w-3" /> amount hidden
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full border border-line px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-smoke">fully public</span>
                          )}
                        </td>
                        <td className="px-3 py-3.5">
                          <button aria-expanded={expanded} aria-label="Details" className="rounded-full p-1.5 text-smoke hover:text-bone">
                            <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
                          </button>
                        </td>
                      </tr>
                      <AnimatePresence initial={false}>
                        {expanded && (
                          <tr>
                            <td colSpan={5} className="p-0">
                              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE_OUT }} className="overflow-hidden">
                                <div className="grid gap-5 bg-ink/60 px-5 py-5 lg:grid-cols-[1fr_auto]">
                                  <div>
                                    <div className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Who can see what</div>
                                    {v && <RevealMatrix reveals={v} />}
                                    {r.counterpartyKey && <p className="mt-3 font-mono text-[11.5px] text-smoke">Counterparty viewing key {r.counterpartyKey.slice(0, 10)}…{r.counterpartyKey.slice(-6)}</p>}
                                  </div>
                                  <div className="flex flex-col items-start gap-2 lg:items-end">
                                    <a href={explorerTx(r.signature)} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 font-mono text-[12px] text-fog hover:text-lime">
                                      {shorten(r.signature, 8, 8)} <ArrowUpRight className="h-3.5 w-3.5" />
                                    </a>
                                    <span className="font-mono text-[11px] text-ash">slot {r.slot.toString()} · {NETWORK_LABEL}</span>
                                  </div>
                                </div>
                              </motion.div>
                            </td>
                          </tr>
                        )}
                      </AnimatePresence>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <p className="mt-3 text-[12px] text-smoke">
          The explorer shows each transaction&apos;s public shell. Encrypted amounts appear only here, for you.
        </p>
      </section>
    </div>
  );
}

function Gate({ icon, title, body, children, compact }: { icon: React.ReactNode; title: string; body: string; children?: React.ReactNode; compact?: boolean }) {
  return (
    <div className={`flex flex-col items-center text-center ${compact ? "px-6 py-14" : "surface rounded-[28px] px-6 py-20"}`}>
      <span className="flex h-12 w-12 items-center justify-center rounded-full border border-line-strong text-lime">{icon}</span>
      <h3 className="mt-5 text-xl font-semibold tracking-[-0.03em]">{title}</h3>
      <p className="mt-2 max-w-md text-[14px] leading-relaxed text-fog">{body}</p>
      {children && <div className="mt-6">{children}</div>}
    </div>
  );
}
