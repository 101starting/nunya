"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Download, KeyRound, Link2Off, TriangleAlert, Wallet as WalletIcon } from "lucide-react";
import { useWallet } from "@/components/providers/WalletProvider";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { AmountInput } from "@/components/app/inputs";
import { FundFlow } from "@/components/app/FundFlow";
import { TransactionStatus } from "@/components/app/TransactionStatus";
import { useTxRunner } from "@/components/app/useTxRunner";
import { RevealMatrix } from "@/components/app/PrivacyModeSelector";
import { Button } from "@/components/ui/Button";
import { PayCard, type RegistryState } from "./PayCard";
import { parsePayHash, type PayRequest } from "@/lib/paylink";
import { MODES } from "@/lib/privacy/modes";
import { explorerTx, NETWORK_LABEL } from "@/lib/config";
import { formatUnits, parseUnits, shorten } from "@/lib/format";
import { EASE_OUT } from "@/lib/motion";

export function PayFlow() {
  const [parsed, setParsed] = useState<ReturnType<typeof parsePayHash> | null>(null);

  useEffect(() => {
    const read = () => setParsed(parsePayHash(window.location.hash));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  if (!parsed) return <div className="h-[60vh]" aria-busy="true" />;
  if (!parsed.ok) return <BrokenLink reason={parsed.reason} />;
  return <PayRequestView req={parsed.request} />;
}

function BrokenLink({ reason }: { reason: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: EASE_OUT }} className="mx-auto flex max-w-md flex-col items-center py-24 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-full border border-line-strong text-fog">
        <Link2Off className="h-6 w-6" />
      </span>
      <h1 className="mt-6 text-3xl font-semibold tracking-[-0.04em]">This link doesn&apos;t add up.</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-fog">{reason}</p>
      <p className="mt-2 text-sm text-smoke">Ask whoever sent it for a fresh one. Nothing was charged.</p>
      <Link href="/" className="mt-8 text-sm text-bone underline decoration-line-strong underline-offset-4 hover:decoration-lime">
        What is NUNYA?
      </Link>
    </motion.div>
  );
}

type Check = "done" | "current" | "todo";

function PayRequestView({ req }: { req: PayRequest }) {
  const wallet = useWallet();
  const p = usePrivacy();
  const { state, run, reset } = useTxRunner();
  const [registry, setRegistry] = useState<RegistryState>("checking");
  const [openAmount, setOpenAmount] = useState("");
  const [ack, setAck] = useState(false);
  const [funding, setFunding] = useState(false);

  useEffect(() => {
    let alive = true;
    setRegistry("checking");
    p.checkRecipient(req.to).then((r) => alive && setRegistry(r === null ? "unknown" : r ? "registered" : "unregistered"));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req.to, p.status, p.heliusConfigured]);

  const asset = req.asset;
  const amountStr = req.amount ?? openAmount;
  const amount = amountStr ? parseUnits(amountStr, asset.decimals) : null;
  const amountError = !req.amount && openAmount ? (amount === null ? `Max ${asset.decimals} decimals` : amount <= 0n ? "Enter more than zero" : null) : null;
  const mode = registry === "registered" ? "private" : "withdraw";
  const modeInfo = MODES.find((m) => m.id === mode)!;

  const privateBal = p.balances.find((b) => b.mint === asset.mint)?.amount ?? 0n;
  const ready = p.status === "ready";
  const shortfall = ready && amount !== null && amount > privateBal ? amount - privateBal : 0n;
  const isSelf = wallet.address === req.to;
  const live = p.heliusConfigured === true;

  const steps: { id: string; label: string; state: Check }[] = useMemo(() => {
    const connected = wallet.status === "connected";
    const unlocked = ready;
    const funded = unlocked && amount !== null && shortfall === 0n;
    const cur = !connected ? 0 : !unlocked ? 1 : !funded ? 2 : 3;
    return ["Connect a wallet", "Unlock private balance", `Have ${amountStr || "the"} ${asset.symbol} private`, "Confirm & pay"].map((label, i) => ({
      id: String(i),
      label,
      state: i < cur ? "done" : i === cur ? "current" : "todo",
    }));
  }, [wallet.status, ready, amount, shortfall, amountStr, asset.symbol]);

  const canPay = live && ready && amount !== null && amount > 0n && !amountError && shortfall === 0n && !isSelf && registry !== "checking" && registry !== "unknown" && (mode === "private" || ack);

  const pay = () => {
    if (!canPay || amount === null) return;
    const params = { recipient: req.to, mint: asset.mint, amount };
    run((s) => (mode === "private" ? p.transfer(params, s) : p.withdraw(params, s)));
  };

  const downloadReceipt = (signature: string, slot: bigint) => {
    const lines = [
      "NUNYA payment receipt",
      `Network: Solana ${NETWORK_LABEL}`,
      `Paid to: ${req.to}`,
      `Amount: ${amountStr} ${asset.symbol}`,
      `Mode: ${modeInfo.name}${mode === "private" ? " (asset and amount encrypted onchain)" : " (public withdrawal)"}`,
      req.label ? `Requested by: ${req.label}` : null,
      req.note ? `Note: ${req.note}` : null,
      req.ref ? `Order: #${req.ref}` : null,
      `Signature: ${signature}`,
      `Slot: ${slot.toString()}`,
      `Explorer: ${explorerTx(signature)}`,
    ].filter(Boolean);
    const blob = new Blob([lines.join("\n") + "\n"], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `nunya-receipt-${signature.slice(0, 8)}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] lg:gap-12">
      <div className="lg:sticky lg:top-28">
        <PayCard to={req.to} asset={asset} amount={req.amount ?? (openAmount || undefined)} label={req.label} note={req.note} refId={req.ref} registry={registry} />
        <div className="mt-5">
          <div className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.2em] text-smoke">What the chain will see</div>
          {registry === "registered" || registry === "unregistered" ? (
            <RevealMatrix reveals={modeInfo.reveals} />
          ) : (
            <p className="rounded-xl border border-line px-4 py-3 text-[13px] leading-relaxed text-fog">
              Depends on the recipient: confidential (asset and amount encrypted) if they&apos;ve registered a private wallet, public otherwise. We check before you pay.
            </p>
          )}
        </div>
      </div>

      <section className="surface rounded-[28px] p-5 sm:p-7" aria-label="Pay">
        {state.kind !== "idle" ? (
          <TransactionStatus
            state={state}
            stages={["preparing", "proving", "awaiting-signature", "broadcasting", "confirming", "syncing"]}
            onRetry={pay}
            onReset={() => {
              reset();
              setAck(false);
            }}
            resetLabel={state.kind === "success" ? "Done" : "Back"}
            successTitle={mode === "private" ? "Paid. Quietly." : "Paid."}
            successBody={mode === "private" ? `${shorten(req.to)} can decrypt it with their keys. Nobody else sees the amount.` : "This payment landed as a public withdrawal."}
            successExtra={
              state.kind === "success" ? (
                <div className="flex justify-center">
                  <button onClick={() => downloadReceipt(state.result.signature, state.result.slot)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] text-fog hover:border-line-strong hover:text-bone">
                    <Download className="h-3.5 w-3.5" /> Download receipt
                  </button>
                </div>
              ) : undefined
            }
          />
        ) : (
          <>
            <h2 className="text-2xl font-semibold tracking-[-0.03em]">Pay this request</h2>
            <ol className="mt-6 space-y-1">
              {steps.map((s, i) => (
                <li key={s.id} className="flex items-center gap-3 py-1.5">
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full border text-[11px] transition-colors ${s.state === "done" ? "border-lime bg-lime text-ink" : s.state === "current" ? "border-lime text-lime" : "border-ash text-ash"}`}>
                    {s.state === "done" ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
                  </span>
                  <span className={`text-sm ${s.state === "todo" ? "text-ash" : s.state === "current" ? "text-bone" : "text-fog"}`}>{s.label}</span>
                </li>
              ))}
            </ol>

            <div className="mt-6 border-t border-line pt-6">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={steps.find((s) => s.state === "current")?.id ?? "x"} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.35, ease: EASE_OUT }}>
                  {!live && p.heliusConfigured === false && (
                    <Notice tone="amber">Payments are unavailable right now. The request itself is valid — try again shortly.</Notice>
                  )}

                  {!req.amount && (
                    <div className="mb-6">
                      <div className="mb-3 font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Amount you&apos;re sending</div>
                      <AmountInput id="pay-amount" value={openAmount} onChange={setOpenAmount} decimals={asset.decimals} symbol={asset.symbol} max={ready ? privateBal : null} maxLabel="Private balance" error={amountError} />
                    </div>
                  )}

                  {wallet.status !== "connected" ? (
                    <Action icon={<WalletIcon className="h-4 w-4" />} title="Connect the wallet you'll pay from" body="You'll approve every step in your wallet. Nothing moves without your signature.">
                      <Button onClick={wallet.openModal}>Connect wallet</Button>
                    </Action>
                  ) : isSelf ? (
                    <Notice tone="amber">This request pays the wallet you&apos;re connected with. Switch wallets to pay it.</Notice>
                  ) : p.status === "locked" || p.status === "unlocking" ? (
                    <Action icon={<KeyRound className="h-4 w-4" />} title="Unlock your private balance" body="One message signature derives your keys in this tab. No transaction, no fee.">
                      <Button onClick={() => p.unlock().catch(() => {})} disabled={p.status === "unlocking"}>
                        {p.status === "unlocking" ? "Check wallet…" : "Unlock"}
                      </Button>
                      {p.error && <p className="mt-2 text-xs text-danger">{p.error}</p>}
                    </Action>
                  ) : p.status === "loading" ? (
                    <p className="text-sm text-fog">Loading the privacy SDK…</p>
                  ) : p.status === "error" ? (
                    <Notice tone="danger">{p.error ?? "The privacy SDK couldn't start."}</Notice>
                  ) : ready && shortfall > 0n ? (
                    funding ? (
                      <FundFlow compact presetMint={asset.mint} presetAmount={formatUnits(shortfall, asset.decimals, asset.decimals).replace(/,/g, "")} onFunded={() => setFunding(false)} />
                    ) : (
                      <Action
                        icon={<TriangleAlert className="h-4 w-4" />}
                        title={`You're ${formatUnits(shortfall, asset.decimals)} ${asset.symbol} short`}
                        body={`Private balance: ${formatUnits(privateBal, asset.decimals)} ${asset.symbol}. Top it up from your public wallet — that deposit is public; the payment after it isn't.`}
                      >
                        <Button onClick={() => setFunding(true)}>Fund the difference</Button>
                      </Action>
                    )
                  ) : ready ? (
                    <div>
                      <dl className="divide-y divide-line border-y border-line text-sm">
                        <Row k="Pay" v={<span className="tabular">{amountStr || "—"} {asset.symbol}</span>} />
                        <Row k="To" v={<span className="font-mono text-[13px]">{shorten(req.to, 6, 6)}</span>} />
                        <Row k="Mode" v={<span>{modeInfo.name} <span className="font-mono text-[11px] text-smoke">· {modeInfo.tag}</span></span>} />
                        <Row k="From" v={<span className="text-fog">Your private balance ({formatUnits(privateBal, asset.decimals)} {asset.symbol})</span>} />
                        <Row k="Fees" v={<span className="text-fog">Solana network fee in SOL, shown in your wallet.</span>} />
                      </dl>
                      {mode === "withdraw" && registry === "unregistered" && (
                        <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl border border-amber/25 bg-amber/[0.04] p-4 text-sm">
                          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#c6ff4a]" />
                          <span className="text-fog">I understand this payment is public: asset, amount and recipient will be visible onchain.</span>
                        </label>
                      )}
                      <Button size="lg" magnetic className="mt-6 w-full" onClick={pay} disabled={!canPay}>
                        Pay {amountStr || ""} {asset.symbol}
                      </Button>
                    </div>
                  ) : null}
                </motion.div>
              </AnimatePresence>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function Action({ icon, title, body, children }: { icon: React.ReactNode; title: string; body: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex gap-3">
        <span className="mt-0.5 text-lime">{icon}</span>
        <div>
          <div className="text-[15px] font-medium">{title}</div>
          <p className="mt-1 text-[13px] leading-relaxed text-fog">{body}</p>
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </div>
  );
}

function Notice({ tone, children }: { tone: "amber" | "danger"; children: React.ReactNode }) {
  return (
    <p className={`mb-5 rounded-xl border p-4 text-[13px] leading-relaxed ${tone === "amber" ? "border-amber/25 bg-amber/[0.04] text-fog" : "border-danger/30 bg-danger/[0.05] text-fog"}`} role={tone === "danger" ? "alert" : undefined}>
      {children}
    </p>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[72px_1fr] gap-4 py-3">
      <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-smoke">{k}</dt>
      <dd className="text-bone">{v}</dd>
    </div>
  );
}
