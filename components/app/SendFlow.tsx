"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { useWallet } from "@/components/providers/WalletProvider";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { Button } from "@/components/ui/Button";
import { AmountInput, RecipientInput, TokenSelector, type RecipientCheck } from "./inputs";
import { ASSETS } from "@/lib/assets";
import { PrivacyModeSelector, RevealMatrix } from "./PrivacyModeSelector";
import { TransactionStatus } from "./TransactionStatus";
import { useTxRunner } from "./useTxRunner";
import { MODES, type ModeId } from "@/lib/privacy/modes";
import { SOL_MINT_ADDRESS, type AssetBalance } from "@/lib/privacy/engine";
import { formatUnits, isSolanaAddress, parseUnits, shorten } from "@/lib/format";
import { NETWORK_LABEL } from "@/lib/config";
import { EASE_OUT } from "@/lib/motion";

export interface LensState {
  mode: ModeId | "deposit" | "receive";
  amount: string;
  symbol: string;
  recipient: string;
  sender: string | null;
}

const FALLBACK_ASSETS: AssetBalance[] = [{ mint: SOL_MINT_ADDRESS, symbol: "SOL", decimals: 9, amount: 0n, notes: 0 }];
// Session-only memory. Recipients never touch localStorage: this is a privacy app.
const sessionRecents: string[] = [];

export function SendFlow({ onLens }: { onLens: (l: LensState) => void }) {
  const wallet = useWallet();
  const p = usePrivacy();
  const { state, run, reset } = useTxRunner();

  const assets = p.balances.length ? p.balances : FALLBACK_ASSETS;
  const [mint, setMint] = useState(SOL_MINT_ADDRESS);
  const asset = assets.find((a) => a.mint === mint) ?? assets[0];
  const [amount, setAmount] = useState("");
  const [recipient, setRecipient] = useState("");
  const [check, setCheck] = useState<RecipientCheck>("idle");
  const [mode, setMode] = useState<ModeId>("private");
  const [reviewing, setReviewing] = useState(false);
  const [ack, setAck] = useState(false);

  const ready = p.status === "ready";
  const live = ready && p.heliusConfigured === true;

  // Prefill from a link, e.g. the Quantum Vault's "move from your private balance" (/app/send?to=…&asset=USDC).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const to = q.get("to");
    if (to && isSolanaAddress(to)) setRecipient(to);
    const sym = q.get("asset")?.toUpperCase();
    const m = sym ? ASSETS.find((a) => a.symbol === sym)?.mint : undefined;
    if (m) setMint(m);
  }, []);

  // Recipient validation + registry lookup (debounced).
  useEffect(() => {
    if (!recipient) return setCheck("idle");
    if (!isSolanaAddress(recipient)) return setCheck("invalid");
    if (recipient === wallet.address) return setCheck("self");
    setCheck("checking");
    let alive = true;
    const t = setTimeout(async () => {
      const r = await p.checkRecipient(recipient);
      if (!alive) return;
      setCheck(r === null ? "unknown" : r ? "registered" : "unregistered");
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipient, wallet.address, p.status]);

  // Pick the honest default mode for the recipient.
  useEffect(() => {
    if (check === "unregistered") setMode("withdraw");
    if (check === "registered") setMode("private");
  }, [check]);

  const parsed = amount ? parseUnits(amount, asset.decimals) : null;
  const amountError = useMemo(() => {
    if (!amount) return null;
    if (parsed === null) return `Max ${asset.decimals} decimals`;
    if (parsed <= 0n) return "Enter more than zero";
    if (ready && parsed > asset.amount) return "More than your private balance";
    return null;
  }, [amount, parsed, asset, ready]);

  const recipientOk = check === "registered" || check === "unregistered" || check === "unknown";
  const modeBlocked = check === "unregistered" ? "Recipient has no private wallet." : undefined;
  const formValid = parsed !== null && parsed > 0n && !amountError && recipientOk && !(mode === "private" && modeBlocked) && mode !== "anonymous";

  useEffect(() => {
    onLens({ mode, amount: amount || "0", symbol: asset.symbol, recipient: isSolanaAddress(recipient) ? recipient : "", sender: wallet.address });
  }, [mode, amount, asset.symbol, recipient, wallet.address, onLens]);

  const execute = () => {
    if (!formValid || parsed === null || !live) return;
    if (!sessionRecents.includes(recipient)) {
      sessionRecents.unshift(recipient);
      sessionRecents.splice(3);
    }
    const params = { recipient, mint: asset.mint, amount: parsed };
    run((onStage) => (mode === "private" ? p.transfer(params, onStage) : p.withdraw(params, onStage)));
  };

  const backToEdit = () => {
    reset();
    setReviewing(false);
    setAck(false);
  };

  if (state.kind !== "idle") {
    return (
      <TransactionStatus
        state={state}
        stages={["preparing", "proving", "awaiting-signature", "broadcasting", "confirming", "syncing"]}
        onRetry={execute}
        onReset={() => {
          backToEdit();
          if (state.kind === "success") {
            setAmount("");
            setRecipient("");
          }
        }}
        successTitle={mode === "private" ? "Sent. Quietly." : "Withdrawn."}
        successBody={mode === "private" ? "Asset and amount are encrypted onchain. The recipient decrypts it with their keys." : "The funds landed publicly at the recipient address. Your remaining private balance stays encrypted."}
      />
    );
  }

  const m = MODES.find((x) => x.id === mode)!;

  return (
    <AnimatePresence mode="wait" initial={false}>
      {!reviewing ? (
        <motion.form
          key="edit"
          initial={{ opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -12 }}
          transition={{ duration: 0.4, ease: EASE_OUT }}
          onSubmit={(e) => {
            e.preventDefault();
            if (wallet.status !== "connected") return wallet.openModal();
            if (formValid) setReviewing(true);
          }}
          className="space-y-8"
          noValidate
        >
          <Step n="01" label="Asset & amount">
            <div className="flex items-center justify-between gap-3">
              <TokenSelector assets={assets} value={asset.mint} onChange={setMint} />
              <span className="text-right font-mono text-[11px] uppercase tracking-[0.14em] text-smoke">from private balance</span>
            </div>
            <div className="mt-5">
              <AmountInput
                id="send-amount"
                value={amount}
                onChange={setAmount}
                decimals={asset.decimals}
                symbol={asset.symbol}
                max={ready ? asset.amount : null}
                maxLabel={ready ? "Private balance" : "Private balance (locked)"}
                error={amountError}
              />
            </div>
          </Step>

          <Step n="02" label="Recipient" htmlFor="send-recipient">
            <RecipientInput id="send-recipient" value={recipient} onChange={setRecipient} check={check} recents={sessionRecents} />
          </Step>

          <Step n="03" label="What it reveals">
            <PrivacyModeSelector value={mode} onChange={setMode} disabledModes={modeBlocked ? { private: modeBlocked } : {}} />
          </Step>

          <div className="flex flex-col-reverse items-stretch gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-mono text-[11px] leading-relaxed text-smoke">
              {wallet.status !== "connected" ? "Connect a wallet to continue." : !ready ? "Unlock your private balance to send." : "Review before anything is signed."}
            </p>
            <Button type="submit" size="lg" disabled={wallet.status === "connected" && !formValid}>
              {wallet.status !== "connected" ? "Connect wallet" : "Review"}
            </Button>
          </div>
        </motion.form>
      ) : (
        <motion.div key="review" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ duration: 0.4, ease: EASE_OUT }}>
          <button onClick={() => setReviewing(false)} className="mb-6 inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-smoke hover:text-bone">
            <ArrowLeft className="h-3.5 w-3.5" /> Edit
          </button>
          <h3 className="text-3xl font-semibold tracking-[-0.04em]">
            {mode === "private" ? "Send privately?" : "Withdraw to public?"}
          </h3>
          <dl className="mt-6 divide-y divide-line border-y border-line">
            <PreviewRow k="Amount" v={<span className="tabular">{amount} {asset.symbol}</span>} />
            <PreviewRow k="Asset" v={<span className="font-mono text-[13px]">{asset.symbol} · {shorten(asset.mint)}</span>} />
            <PreviewRow k="From" v={<span className="font-mono text-[13px]">Private balance of {wallet.address ? shorten(wallet.address) : "—"}</span>} />
            <PreviewRow k="To" v={<span className="break-all font-mono text-[13px]">{recipient}</span>} />
            <PreviewRow k="Mode" v={<span>{m.name} <span className="font-mono text-[11px] text-smoke">· {m.tag}</span></span>} />
            <PreviewRow k="Network" v={<span>Solana {NETWORK_LABEL}</span>} />
            <PreviewRow
              k="Fees"
              v={
                <span className="text-fog">
                  Solana network fee, paid in SOL from your public balance
                  {p.publicSol !== null && <> (available {formatUnits(p.publicSol, 9, 4)} SOL)</>}. Your wallet shows the exact amount before you approve.
                </span>
              }
            />
          </dl>
          <div className="mt-6">
            <div className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">What the chain sees</div>
            <RevealMatrix reveals={m.reveals} />
          </div>
          <ul className="mt-5 space-y-1.5 text-[13px] text-fog">
            {m.notes.map((n) => (
              <li key={n} className="flex gap-2">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-smoke" /> {n}
              </li>
            ))}
          </ul>
          {mode === "withdraw" && (
            <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-xl border border-amber/25 bg-amber/[0.04] p-4 text-sm">
              <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#c6ff4a]" />
              <span>
                <span className="flex items-center gap-1.5 font-medium text-amber">
                  <TriangleAlert className="h-3.5 w-3.5" /> This one is public.
                </span>
                <span className="text-fog">I understand the asset, amount and recipient of this withdrawal will be visible onchain.</span>
              </span>
            </label>
          )}
          {!live && (
            <p className="mt-6 rounded-xl border border-line bg-white/[0.02] p-4 text-sm text-fog">
              {p.heliusConfigured === false
                ? "Private transactions are unavailable right now. Try again shortly."
                : "Unlock your private balance first."}
            </p>
          )}
          <div className="mt-8 flex justify-end">
            <Button size="lg" magnetic onClick={execute} disabled={!live || (mode === "withdraw" && !ack)}>
              Confirm & sign
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Step({ n, label, htmlFor, children }: { n: string; label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-4 flex w-full items-center gap-3 font-mono text-[11px] uppercase tracking-[0.18em] text-smoke">
        <span className="text-lime">{n}</span>
        {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
        <span className="h-px flex-1 bg-line" aria-hidden />
      </legend>
      {children}
    </fieldset>
  );
}

export function PreviewRow({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[88px_1fr] gap-4 py-3 text-sm sm:grid-cols-[120px_1fr]">
      <dt className="font-mono text-[11px] uppercase tracking-[0.16em] text-smoke">{k}</dt>
      <dd className="text-bone">{v}</dd>
    </div>
  );
}
