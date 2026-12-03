"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowUpRight, Check, Download, FileUp, Loader2, RotateCcw, TriangleAlert, X } from "lucide-react";
import { useWallet } from "@/components/providers/WalletProvider";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { AccessGate } from "@/components/app/AccessGate";
import { TokenSelector } from "@/components/app/inputs";
import { FundFlow } from "@/components/app/FundFlow";
import { RevealMatrix } from "@/components/app/PrivacyModeSelector";
import { STAGES } from "@/components/app/useTxRunner";
import { Button } from "@/components/ui/Button";
import { ASSETS, assetByMint } from "@/lib/assets";
import { chunk, downloadText, MAX_ROWS, parsePayroll, TEMPLATE, toCsv, type PayrollRow } from "@/lib/payroll";
import { explainError, MAX_BATCH, type TxStage } from "@/lib/privacy/engine";
import { MODES } from "@/lib/privacy/modes";
import { explorerTx, NETWORK_LABEL } from "@/lib/config";
import { formatUnits, shorten } from "@/lib/format";
import { EASE_OUT } from "@/lib/motion";

type Reg = "checking" | "registered" | "unregistered" | "unknown";
type Route = "private" | "public" | "skip" | "pending" | "invalid" | "unknown";
interface Batch {
  id: string;
  kind: "private" | "public";
  rows: PayrollRow[];
  status: "pending" | "running" | "done" | "failed";
  stage?: TxStage;
  signature?: string;
  error?: string;
  /** Failed after broadcast: it may still land, so it must never be resent blindly. */
  uncertain?: boolean;
}

export function PayrollTool() {
  const wallet = useWallet();
  const p = usePrivacy();
  const [mint, setMint] = useState(ASSETS[0].mint);
  const asset = assetByMint(mint) ?? ASSETS[0];
  const [text, setText] = useState("");
  const [parsedText, setParsedText] = useState("");
  const [reg, setReg] = useState<Record<string, Reg>>({});
  const [allowPublic, setAllowPublic] = useState(false);
  const [phase, setPhase] = useState<"edit" | "review" | "run">("edit");
  const [ack, setAck] = useState(false);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [running, setRunning] = useState(false);
  const [funding, setFunding] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true; // re-arm after StrictMode's simulated unmount
    return () => {
      alive.current = false;
    };
  }, []);

  // Debounced parse
  useEffect(() => {
    const t = setTimeout(() => setParsedText(text), 220);
    return () => clearTimeout(t);
  }, [text]);
  const { rows, skipped, truncated } = useMemo(() => parsePayroll(parsedText, asset.decimals), [parsedText, asset.decimals]);

  // Registry lookups for every valid, unseen address (4 at a time).
  useEffect(() => {
    const todo = [...new Set(rows.filter((r) => !r.error).map((r) => r.address))].filter((a) => !reg[a]);
    if (!todo.length) return;
    setReg((m) => ({ ...m, ...Object.fromEntries(todo.map((a) => [a, "checking" as Reg])) }));
    let cancelled = false;
    (async () => {
      const queue = [...todo];
      const worker = async () => {
        while (queue.length && !cancelled) {
          const a = queue.shift()!;
          const r = await p.checkRecipient(a);
          if (!cancelled) setReg((m) => ({ ...m, [a]: r === null ? "unknown" : r ? "registered" : "unregistered" }));
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, p.status]);

  // Status changes (e.g. unavailable → live) invalidate "unknown" lookups.
  useEffect(() => setReg((m) => Object.fromEntries(Object.entries(m).filter(([, v]) => v !== "unknown"))), [p.status]);

  const routeOf = useCallback(
    (r: PayrollRow): Route => {
      if (r.error) return "invalid";
      const s = reg[r.address];
      if (!s || s === "checking") return "pending";
      if (s === "unknown") return "unknown";
      if (s === "registered") return "private";
      return allowPublic ? "public" : "skip";
    },
    [reg, allowPublic],
  );

  const routed = rows.map((r) => ({ row: r, route: routeOf(r) }));
  const priv = routed.filter((x) => x.route === "private").map((x) => x.row);
  const pub = routed.filter((x) => x.route === "public").map((x) => x.row);
  const count = (k: Route) => routed.filter((x) => x.route === k).length;
  const total = [...priv, ...pub].reduce((s, r) => s + (r.amount ?? 0n), 0n);
  const privateBal = p.balances.find((b) => b.mint === asset.mint)?.amount ?? 0n;
  const ready = p.status === "ready";
  const live = ready && p.heliusConfigured === true;
  const shortfall = ready && total > privateBal ? total - privateBal : 0n;
  const plan = useMemo(() => [...chunk(priv).map((rows) => ({ kind: "private" as const, rows })), ...pub.map((r) => ({ kind: "public" as const, rows: [r] }))], [priv, pub]);
  const blocked = count("pending") > 0 || count("unknown") > 0;
  const canReview = wallet.status === "connected" && plan.length > 0 && !blocked;
  const canStart = live && shortfall === 0n && plan.length > 0 && (pub.length === 0 || ack);

  const removeLine = (line: number) => setText((t) => t.split(/\r?\n/).filter((_, i) => i !== line - 1).join("\n"));

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 200_000) return alert("That file is over 200 KB. Split it into smaller payrolls.");
    setText(await f.text());
  };

  const runBatches = async (list: Batch[]) => {
    setRunning(true);
    const out = [...list];
    for (let i = 0; i < out.length; i++) {
      if (!alive.current) break;
      if (out[i].status === "done") continue;
      out[i] = { ...out[i], status: "running", stage: "preparing", error: undefined };
      setBatches([...out]);
      const onStage = (s: TxStage) => {
        out[i] = { ...out[i], stage: s };
        if (alive.current) setBatches([...out]);
      };
      try {
        const b = out[i];
        const res =
          b.kind === "private"
            ? await p.multiTransfer({ mint: asset.mint, payments: b.rows.map((r) => ({ recipient: r.address, amount: r.amount! })) }, onStage)
            : await p.withdraw({ recipient: b.rows[0].address, mint: asset.mint, amount: b.rows[0].amount! }, onStage);
        out[i] = { ...out[i], status: "done", signature: res.signature, stage: undefined };
      } catch (e) {
        const last = out[i].stage;
        const uncertain = last === "broadcasting" || last === "confirming" || last === "syncing";
        out[i] = {
          ...out[i],
          status: "failed",
          uncertain,
          error: uncertain ? `${explainError(e)} It may still confirm — check your activity before running anything again.` : explainError(e),
          stage: undefined,
        };
        if (alive.current) setBatches([...out]);
        break; // stop on first failure; the rest stay pending
      }
      if (alive.current) setBatches([...out]);
    }
    if (alive.current) setRunning(false);
  };

  const start = () => {
    if (!canStart) return;
    const list: Batch[] = plan.map((b, i) => ({ id: `b${i}`, kind: b.kind, rows: b.rows, status: "pending" }));
    setBatches(list);
    setPhase("run");
    runBatches(list);
  };

  const exportReceipt = () => {
    const out: (string | number)[][] = [["line", "label", "address", "amount", "asset", "mode", "status", "signature", "explorer"]];
    for (const b of batches)
      for (const r of b.rows)
        out.push([r.line, r.label ?? "", r.address, r.amountStr, asset.symbol, b.kind === "private" ? "confidential" : "public withdrawal", b.status, b.signature ?? "", b.signature ? explorerTx(b.signature) : ""]);
    downloadText(`nunya-payroll-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(out));
  };

  /* ───────────── Run view ───────────── */
  if (phase === "run") {
    const done = batches.filter((b) => b.status === "done").length;
    const failed = batches.find((b) => b.status === "failed");
    const finished = !running && (done === batches.length || failed);
    const paidRows = batches.filter((b) => b.status === "done").reduce((s, b) => s + b.rows.length, 0);
    return (
      <section className="surface mx-auto max-w-3xl rounded-[28px] p-5 sm:p-8" aria-live="polite">
        <div className="flex items-end justify-between gap-4">
          <div>
            <div className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-smoke">Payroll run · {asset.symbol}</div>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.04em]">
              {finished ? (failed ? "Paused." : "Everyone's paid.") : "Paying quietly…"}
            </h2>
          </div>
          <div className="text-right font-mono text-[12px] text-fog tabular">
            {done}/{batches.length} transactions
            <br />
            {paidRows} recipients paid
          </div>
        </div>
        <div className="mt-5 h-1 overflow-hidden rounded-full bg-line">
          <motion.div className="h-full bg-lime" animate={{ width: `${(done / Math.max(batches.length, 1)) * 100}%` }} transition={{ duration: 0.6, ease: EASE_OUT }} />
        </div>
        <ol className="mt-6 divide-y divide-line border-y border-line">
          {batches.map((b, i) => {
            const sum = b.rows.reduce((s, r) => s + (r.amount ?? 0n), 0n);
            return (
              <li key={b.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-3">
                  <span className={`flex h-7 w-7 items-center justify-center rounded-full border ${b.status === "done" ? "border-lime bg-lime text-ink" : b.status === "failed" ? "border-danger/60 text-danger" : b.status === "running" ? "border-lime text-lime" : "border-ash text-ash"}`}>
                    {b.status === "done" ? <Check className="h-4 w-4" strokeWidth={3} /> : b.status === "failed" ? <X className="h-4 w-4" /> : b.status === "running" ? <Loader2 className="h-4 w-4 animate-spin" /> : <span className="text-[11px]">{i + 1}</span>}
                  </span>
                  <div>
                    <div className="text-sm">
                      {b.kind === "private" ? `Confidential batch · ${b.rows.length} recipient${b.rows.length > 1 ? "s" : ""}` : `Public withdrawal · ${b.rows[0].label ?? shorten(b.rows[0].address)}`}
                    </div>
                    <div className="font-mono text-[11.5px] text-smoke">
                      {formatUnits(sum, asset.decimals)} {asset.symbol}
                      {b.status === "running" && b.stage && <> · {STAGES.find((s) => s.id === b.stage)?.label}</>}
                    </div>
                    {b.error && <div className="mt-1 text-[12.5px] text-danger">{b.error}</div>}
                  </div>
                </div>
                {b.signature && (
                  <a href={explorerTx(b.signature)} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 self-start font-mono text-[12px] text-fog hover:text-lime sm:self-auto">
                    {shorten(b.signature, 6, 6)} <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                )}
              </li>
            );
          })}
        </ol>
        {running && batches.some((b) => b.stage === "awaiting-signature") && <p className="mt-5 text-sm text-fog">Approve in your wallet — one signature per transaction.</p>}
        {finished && (
          <div className="mt-6 flex flex-wrap gap-2">
            {failed && !failed.uncertain && (
              <Button onClick={() => runBatches(batches)}>
                <RotateCcw className="h-4 w-4" /> Retry remaining
              </Button>
            )}
            <Button variant="quiet" onClick={exportReceipt}>
              <Download className="h-4 w-4" /> Download receipt (CSV)
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setPhase("edit");
                setBatches([]);
                setAck(false);
                if (!failed) setText("");
              }}
            >
              {failed ? "Back to edit" : "New payroll"}
            </Button>
          </div>
        )}
      </section>
    );
  }

  /* ───────────── Edit / review ───────────── */
  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
      <div className="min-w-0 space-y-6">
        <section className="surface rounded-[28px] p-5 sm:p-8">
          <AccessGate />
          <AnimatePresence mode="wait" initial={false}>
            {phase === "edit" ? (
              <motion.div key="edit" className="mt-8" initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.35, ease: EASE_OUT }}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <TokenSelector assets={ASSETS.map((a) => ({ ...a, amount: p.balances.find((b) => b.mint === a.mint)?.amount ?? 0n }))} value={mint} onChange={setMint} />
                  <div className="flex gap-2">
                    <input ref={fileRef} type="file" accept=".csv,.txt,text/csv,text/plain" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Upload CSV" />
                    <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] text-fog hover:border-line-strong hover:text-bone">
                      <FileUp className="h-3.5 w-3.5" /> Upload CSV
                    </button>
                    <button type="button" onClick={() => downloadText("nunya-payroll-template.csv", TEMPLATE)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] text-fog hover:border-line-strong hover:text-bone">
                      <Download className="h-3.5 w-3.5" /> Template
                    </button>
                  </div>
                </div>
                <label htmlFor="payroll-input" className="mt-6 block font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">
                  Recipients — name, address, amount
                </label>
                <textarea
                  id="payroll-input"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  spellCheck={false}
                  rows={7}
                  placeholder={`Ana, <solana address>, 1.25\nBen, <solana address>, 0.8\n…up to ${MAX_ROWS} rows`}
                  className="mt-2 w-full resize-y rounded-2xl border border-line bg-[#060706] px-4 py-3 font-mono text-[13px] leading-relaxed text-bone placeholder:text-ash transition-colors focus:border-lime/50 focus:outline-none focus-visible:outline-none"
                />
                <p className="mt-2 font-mono text-[11px] text-smoke">
                  Comma, semicolon or tab separated. Headers and lines starting with # are ignored.
                  {skipped > 0 && ` Skipped ${skipped} non-data line${skipped > 1 ? "s" : ""}.`}
                  {truncated && <span className="text-amber"> Only the first {MAX_ROWS} rows are used.</span>}
                </p>

                {rows.length > 0 && <RowTable rows={routed} asset={asset} onRemove={removeLine} />}

                <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-4 text-sm">
                  <input type="checkbox" checked={allowPublic} onChange={(e) => setAllowPublic(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#c6ff4a]" />
                  <span>
                    <span className="font-medium">Pay unregistered recipients publicly</span>
                    <span className="block text-[13px] text-fog">
                      One public withdrawal each — their amount and asset will be visible. Off by default; unregistered rows are skipped.
                    </span>
                  </span>
                </label>
              </motion.div>
            ) : (
              <motion.div key="review" className="mt-8" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={{ duration: 0.35, ease: EASE_OUT }}>
                <button onClick={() => setPhase("edit")} className="mb-5 inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-smoke hover:text-bone">
                  <ArrowLeft className="h-3.5 w-3.5" /> Edit
                </button>
                <h3 className="text-3xl font-semibold tracking-[-0.04em]">Run this payroll?</h3>
                <p className="mt-2 text-[15px] text-fog">
                  {plan.length} transaction{plan.length > 1 ? "s" : ""}, one wallet approval each. We stop at the first failure — nothing after it is sent.
                </p>
                <ol className="mt-6 divide-y divide-line border-y border-line">
                  {plan.map((b, i) => (
                    <li key={i} className="flex items-center justify-between gap-3 py-3 text-sm">
                      <span>
                        <span className="font-mono text-[11px] text-smoke">{String(i + 1).padStart(2, "0")}</span>{" "}
                        {b.kind === "private" ? `Confidential · ${b.rows.length} recipient${b.rows.length > 1 ? "s" : ""}` : `Public withdrawal · ${b.rows[0].label ?? shorten(b.rows[0].address)}`}
                      </span>
                      <span className="font-mono text-[12.5px] text-fog tabular">
                        {formatUnits(b.rows.reduce((s, r) => s + (r.amount ?? 0n), 0n), asset.decimals)} {asset.symbol}
                      </span>
                    </li>
                  ))}
                </ol>
                {priv.length > 0 && (
                  <div className="mt-6">
                    <div className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Confidential batches reveal</div>
                    <RevealMatrix reveals={MODES[0].reveals} />
                    <p className="mt-2 text-[12.5px] text-smoke">Each batch is one transaction: recipients can&apos;t see each other&apos;s amounts.</p>
                  </div>
                )}
                {pub.length > 0 && (
                  <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-xl border border-amber/25 bg-amber/[0.04] p-4 text-sm">
                    <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#c6ff4a]" />
                    <span className="text-fog">
                      I understand {pub.length} payment{pub.length > 1 ? "s are" : " is"} public: asset, amount and recipient will be visible onchain.
                    </span>
                  </label>
                )}
                {!live && (
                  <p className="mt-6 rounded-xl border border-line bg-white/[0.02] p-4 text-sm text-fog">
                    {p.heliusConfigured === false ? "Private transactions are unavailable right now. Try again shortly." : "Unlock your private balance first."}
                  </p>
                )}
                <Button size="lg" magnetic className="mt-8 w-full sm:w-auto" onClick={start} disabled={!canStart}>
                  Confirm & start · {formatUnits(total, asset.decimals)} {asset.symbol}
                </Button>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
        {funding && ready && shortfall > 0n && (
          <section className="surface rounded-[28px] p-5 sm:p-8">
            <FundFlow compact presetMint={asset.mint} presetAmount={formatUnits(shortfall, asset.decimals, asset.decimals).replace(/,/g, "")} onFunded={() => setFunding(false)} />
          </section>
        )}
      </div>

      {/* Summary */}
      <aside className="space-y-4 xl:sticky xl:top-24 xl:self-start" aria-label="Payroll summary">
        <div className="surface rounded-[24px] p-5">
          <div className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-smoke">Summary · {NETWORK_LABEL}</div>
          <div className="mt-3 text-4xl font-semibold tracking-[-0.05em] tabular">
            {formatUnits(total, asset.decimals)} <span className="text-lg text-smoke">{asset.symbol}</span>
          </div>
          <dl className="mt-5 space-y-2 text-sm">
            <SumRow k="Confidential" v={`${count("private")}`} tone="lime" />
            <SumRow k="Public" v={`${count("public")}`} tone={count("public") ? "amber" : undefined} />
            <SumRow k="Skipped (unregistered)" v={`${count("skip")}`} />
            <SumRow k="Invalid" v={`${count("invalid")}`} tone={count("invalid") ? "danger" : undefined} />
            {count("pending") > 0 && <SumRow k="Checking registry" v={`${count("pending")}`} />}
            <div className="my-3 h-px bg-line" />
            <SumRow k="Transactions to sign" v={`${plan.length}`} />
            <SumRow k="Private balance" v={ready ? `${formatUnits(privateBal, asset.decimals)} ${asset.symbol}` : "locked"} />
          </dl>
          {shortfall > 0n && (
            <div className="mt-4 rounded-xl border border-amber/25 bg-amber/[0.04] p-3 text-[13px] text-fog">
              <div className="flex items-center gap-2 font-medium text-amber">
                <TriangleAlert className="h-3.5 w-3.5" /> Short by {formatUnits(shortfall, asset.decimals)} {asset.symbol}
              </div>
              {!funding && (
                <button onClick={() => setFunding(true)} className="mt-2 text-bone underline decoration-line-strong underline-offset-4 hover:decoration-lime">
                  Fund the difference
                </button>
              )}
            </div>
          )}
          {count("unknown") > 0 && <p className="mt-4 text-[13px] text-smoke">Registry lookups need a live Helius connection, so routes can&apos;t be decided here.</p>}
          {phase === "edit" && (
            <Button className="mt-5 w-full" onClick={() => (wallet.status !== "connected" ? wallet.openModal() : setPhase("review"))} disabled={wallet.status === "connected" && !canReview}>
              {wallet.status !== "connected" ? "Connect wallet" : "Review payroll"}
            </Button>
          )}
        </div>
        <p className="px-1 text-[12.5px] leading-relaxed text-smoke">
          Up to {MAX_BATCH} recipients share one confidential transaction. Very fragmented balances may need a merge first; we&apos;ll tell you if so.
          Recipient lists stay in this tab — nothing is uploaded.
        </p>
      </aside>
    </div>
  );
}

function RowTable({ rows, asset, onRemove }: { rows: { row: PayrollRow; route: Route }[]; asset: { symbol: string; decimals: number }; onRemove: (line: number) => void }) {
  const chip: Record<Route, { t: string; c: string }> = {
    private: { t: "Confidential", c: "border-lime/30 text-lime" },
    public: { t: "Public", c: "border-amber/30 text-amber" },
    skip: { t: "Not registered", c: "border-line text-smoke" },
    pending: { t: "Checking…", c: "border-line text-smoke" },
    invalid: { t: "Invalid", c: "border-danger/40 text-danger" },
    unknown: { t: "Unknown", c: "border-line text-smoke" },
  };
  return (
    <div className="mt-6 overflow-hidden rounded-2xl border border-line">
      <div className="max-h-[420px] overflow-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="sticky top-0 bg-ink-3 font-mono text-[10.5px] uppercase tracking-[0.16em] text-smoke">
            <tr>
              <th className="px-4 py-2.5 font-normal">#</th>
              <th className="px-4 py-2.5 font-normal">Recipient</th>
              <th className="px-4 py-2.5 text-right font-normal">Amount</th>
              <th className="px-4 py-2.5 font-normal">Route</th>
              <th className="w-10 px-2 py-2.5" aria-label="Remove" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(({ row, route }) => (
              <tr key={row.id} className="transition-colors hover:bg-white/[0.02]">
                <td className="px-4 py-2.5 font-mono text-[11.5px] text-ash">{row.line}</td>
                <td className="px-4 py-2.5">
                  {row.label && <div className="text-[13px]">{row.label}</div>}
                  <div className="font-mono text-[12px] text-fog">{row.address.length > 16 ? shorten(row.address, 6, 6) : row.address || "—"}</div>
                  {row.error && <div className="text-[12px] text-danger">{row.error}</div>}
                </td>
                <td className="px-4 py-2.5 text-right font-mono text-[13px] tabular">
                  {row.amount !== null ? formatUnits(row.amount, asset.decimals) : row.amountStr || "—"} <span className="text-smoke">{asset.symbol}</span>
                </td>
                <td className="px-4 py-2.5">
                  <span className={`inline-flex rounded-full border px-2 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.12em] ${chip[route].c}`}>{chip[route].t}</span>
                </td>
                <td className="px-2 py-2.5">
                  <button onClick={() => onRemove(row.line)} className="rounded-full p-1.5 text-smoke hover:bg-white/5 hover:text-bone" aria-label={`Remove line ${row.line}`}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SumRow({ k, v, tone }: { k: string; v: string; tone?: "lime" | "amber" | "danger" }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-fog">{k}</dt>
      <dd className={`font-mono tabular ${tone === "lime" ? "text-lime" : tone === "amber" ? "text-amber" : tone === "danger" ? "text-danger" : "text-bone"}`}>{v}</dd>
    </div>
  );
}
