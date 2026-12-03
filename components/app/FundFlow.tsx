"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft } from "lucide-react";
import { useWallet } from "@/components/providers/WalletProvider";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { Button } from "@/components/ui/Button";
import { AmountInput, TokenSelector } from "./inputs";
import { RevealMatrix } from "./PrivacyModeSelector";
import { PreviewRow, Step, type LensState } from "./SendFlow";
import { TransactionStatus } from "./TransactionStatus";
import { useTxRunner } from "./useTxRunner";
import { DEPOSIT_REVEALS } from "@/lib/privacy/modes";
import { SOL_MINT_ADDRESS, type TxResult } from "@/lib/privacy/engine";
import { ASSETS, assetByMint } from "@/lib/assets";
import { formatUnits, parseUnits, shorten } from "@/lib/format";
import { LINKS, NETWORK, NETWORK_LABEL } from "@/lib/config";
import { EASE_OUT } from "@/lib/motion";

/** Leave room for fees and rent when the user hits Max on SOL. */
const FEE_BUFFER = 5_000_000n; // 0.005 SOL

export function FundFlow({
  onLens,
  presetMint,
  presetAmount,
  onFunded,
  compact = false,
}: {
  onLens?: (l: LensState) => void;
  presetMint?: string;
  presetAmount?: string;
  onFunded?: (r: TxResult) => void;
  compact?: boolean;
}) {
  const wallet = useWallet();
  const p = usePrivacy();
  const { state, run, reset } = useTxRunner();
  const [mint, setMint] = useState(presetMint ?? SOL_MINT_ADDRESS);
  const [amount, setAmount] = useState(presetAmount ?? "");
  const [reviewing, setReviewing] = useState(false);
  const [publicBal, setPublicBal] = useState<bigint | null>(null);

  const asset = assetByMint(mint) ?? ASSETS[0];
  const isSol = mint === SOL_MINT_ADDRESS;
  const ready = p.status === "ready";
  const live = ready && p.heliusConfigured === true;

  // Public balance of the selected asset (real chain data).
  useEffect(() => {
    let alive = true;
    setPublicBal(null);
    if (!wallet.address) return;
    (isSol ? Promise.resolve(p.publicSol) : p.publicBalance(mint)).then((b) => alive && setPublicBal(b ?? null));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mint, wallet.address, p.publicSol, state.kind]);

  const spendable = publicBal === null ? null : isSol ? (publicBal > FEE_BUFFER ? publicBal - FEE_BUFFER : 0n) : publicBal;
  const parsed = amount ? parseUnits(amount, asset.decimals) : null;
  const error = useMemo(() => {
    if (!amount) return null;
    if (parsed === null) return `Max ${asset.decimals} decimals`;
    if (parsed <= 0n) return "Enter more than zero";
    if (spendable !== null && parsed > spendable) return isSol ? "Leave a little SOL for fees" : `More than your public ${asset.symbol}`;
    return null;
  }, [amount, parsed, spendable, asset, isSol]);
  const valid = parsed !== null && parsed > 0n && !error;

  useEffect(() => {
    onLens?.({ mode: "deposit", amount: amount || "0", symbol: asset.symbol, recipient: wallet.address ?? "", sender: wallet.address });
  }, [amount, asset.symbol, wallet.address, onLens]);

  const execute = () => {
    if (!valid || parsed === null || !live) return;
    run((onStage) =>
      p.deposit({ mint, amount: parsed }, onStage).then((r) => {
        onFunded?.(r);
        return r;
      }),
    );
  };

  if (state.kind !== "idle") {
    return (
      <TransactionStatus
        state={state}
        stages={["preparing", "awaiting-signature", "broadcasting", "confirming", "syncing"]}
        onRetry={execute}
        onReset={() => {
          reset();
          setReviewing(false);
          if (state.kind === "success") setAmount("");
        }}
        successTitle="Funded. Now it's nunya business."
        successBody="The deposit itself is public. From here on, your private balance is encrypted."
        resetLabel={onFunded ? "Continue" : "Fund again"}
      />
    );
  }

  const assets = ASSETS.map((a) => ({ mint: a.mint, symbol: a.symbol, decimals: a.decimals, amount: a.mint === mint && publicBal !== null ? publicBal : a.mint === SOL_MINT_ADDRESS ? p.publicSol ?? 0n : 0n }));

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
            if (valid) setReviewing(true);
          }}
          className="space-y-8"
          noValidate
        >
          <Step n="01" label="Move into your private balance">
            <div className="flex items-center justify-between gap-3">
              <TokenSelector assets={assets} value={mint} onChange={setMint} balanceLabel="public" />
              <span className="text-right font-mono text-[11px] uppercase tracking-[0.14em] text-smoke">from public wallet</span>
            </div>
            <div className="mt-5">
              <AmountInput
                id="fund-amount"
                value={amount}
                onChange={setAmount}
                decimals={asset.decimals}
                symbol={asset.symbol}
                max={spendable}
                maxLabel={isSol ? "Public SOL (minus fee buffer)" : `Public ${asset.symbol}`}
                error={error}
              />
            </div>
            {NETWORK === "devnet" && isSol && p.publicSol === 0n && (
              <p className="mt-4 text-[13px] text-fog">
                Empty on devnet? Grab test SOL from the{" "}
                <a href={LINKS.devnetSol} target="_blank" rel="noreferrer noopener" className="text-bone underline decoration-line-strong underline-offset-4 hover:decoration-lime">
                  devnet faucet
                </a>
                .
              </p>
            )}
          </Step>
          {!compact && (
            <Step n="02" label="What the deposit reveals">
              <RevealMatrix reveals={DEPOSIT_REVEALS} />
              <p className="mt-3 text-[13px] leading-relaxed text-fog">
                Deposits from a public wallet are visible like any transfer. What&apos;s private is what happens next: your
                balance and every confidential transfer after it.
              </p>
            </Step>
          )}
          <div className="flex flex-col-reverse items-stretch gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-mono text-[11px] text-smoke">
              {wallet.status !== "connected" ? "Connect a wallet to continue." : !ready ? "Unlock your private balance to fund it." : "Review before anything is signed."}
            </p>
            <Button type="submit" size="lg" disabled={wallet.status === "connected" && !valid}>
              {wallet.status !== "connected" ? "Connect wallet" : "Review"}
            </Button>
          </div>
        </motion.form>
      ) : (
        <motion.div key="review" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={{ duration: 0.4, ease: EASE_OUT }}>
          <button onClick={() => setReviewing(false)} className="mb-6 inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-smoke hover:text-bone">
            <ArrowLeft className="h-3.5 w-3.5" /> Edit
          </button>
          <h3 className="text-3xl font-semibold tracking-[-0.04em]">Fund your private balance?</h3>
          <dl className="mt-6 divide-y divide-line border-y border-line">
            <PreviewRow k="Amount" v={<span className="tabular">{amount} {asset.symbol}</span>} />
            <PreviewRow k="From" v={<span className="font-mono text-[13px]">{wallet.address ? shorten(wallet.address, 6, 6) : "—"} (public)</span>} />
            <PreviewRow k="To" v={<span>Your private balance · Default Ring</span>} />
            <PreviewRow k="Network" v={<span>Solana {NETWORK_LABEL}</span>} />
            <PreviewRow
              k="Fees"
              v={
                <span className="text-fog">
                  Solana network fee in SOL{p.publicSol !== null && <> · public balance {formatUnits(p.publicSol, 9, 4)} SOL</>}.
                  {!isSol && " The first deposit of a token may also pay a one-time rent to set up its pool account."} Shown in your wallet before approval.
                </span>
              }
            />
          </dl>
          {!live && (
            <p className="mt-6 rounded-xl border border-line bg-white/[0.02] p-4 text-sm text-fog">
              {p.heliusConfigured === false ? "Private transactions are unavailable right now. Try again shortly." : "Unlock your private balance first."}
            </p>
          )}
          <div className="mt-8 flex justify-end">
            <Button size="lg" magnetic onClick={execute} disabled={!live}>
              Confirm & sign
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
