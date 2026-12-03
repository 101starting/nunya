"use client";

/**
 * Quantum Vault — SOL and USDC held by a hash-based one-time signature instead of a wallet key.
 * The recovery phrase lives in memory for this tab only. It is never stored or sent anywhere.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createSolanaRpc, address as toAddress, type Address, type Instruction } from "@solana/kit";
import Link from "next/link";
import { ArrowUpRight, KeyRound, Lock, RefreshCw, ShieldCheck, TriangleAlert } from "lucide-react";
import { useWallet } from "@/components/providers/WalletProvider";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { AmountInput } from "@/components/app/inputs";
import { PreviewRow, Step } from "@/components/app/SendFlow";
import { TransactionStatus } from "@/components/app/TransactionStatus";
import { useTxRunner } from "@/components/app/useTxRunner";
import { explorerAddress } from "@/lib/config";
import { formatUnits, isSolanaAddress, parseUnits, shorten } from "@/lib/format";
import { isMnemonic, newMnemonic, normalize } from "@/lib/quantum/winternitz";
import { Vault, type PinStore, type PinnedOp, type TokenHolding, type VaultState } from "@/lib/quantum/vault";
import { sendVaultTx, vaultRpc, type KitRpc } from "@/lib/quantum/rpc";
import { WALLET_ACCOUNT_LEN, ataOf, decodeTokenAmount } from "@/lib/quantum/winterwallet";
import { ASSETS } from "@/lib/assets";

const USDC = ASSETS.find((a) => a.symbol === "USDC")!;
const USDC_MINT = toAddress(USDC.mint);
type Sym = "SOL" | "USDC";
const DECIMALS: Record<Sym, number> = { SOL: 9, USDC: USDC.decimals };

const FEE_BUFFER = 2_000_000n; // keep 0.002 SOL in the paying wallet (its own rent floor + fees)
// The vault needs only standard Solana RPC. Defaults to the app's proxy; NEXT_PUBLIC_VAULT_RPC can point it elsewhere.
const RPC_OVERRIDE = process.env.NEXT_PUBLIC_VAULT_RPC;
const MAX_VAULTS = 16;
const sol = (l: bigint, max = 6) => formatUnits(l, 9, max);

const pins: PinStore = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
  remove: (k) => {
    try {
      localStorage.removeItem(k);
    } catch {}
  },
};

type Tab = "deposit" | "withdraw" | "close";
type Screen = { k: "locked" } | { k: "backup"; phrase: string } | { k: "open" };
interface Info {
  index: number;
  address: Address;
  state: VaultState;
  pending: PinnedOp | null;
  walletSol: bigint;
  reserve: bigint;
  /** the vault's USDC account (null until the vault exists) */
  usdc: TokenHolding | null;
  walletUsdc: bigint;
}

export function QuantumVault() {
  const wallet = useWallet();
  const { state: tx, run, reset } = useTxRunner();
  const vault = useRef<Vault | null>(null);
  const phrase = useRef<string | null>(null); // memory only, cleared on lock
  const rpc = useRef<KitRpc | null>(null);
  const [screen, setScreen] = useState<Screen>({ k: "locked" });
  const [info, setInfo] = useState<Info | null>(null);
  const [phraseIn, setPhraseIn] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("deposit");
  const [sym, setSym] = useState<Sym>("SOL");
  const [amount, setAmount] = useState("");
  const [receiver, setReceiver] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [done, setDone] = useState("");

  const getRpc = useCallback(() => (rpc.current ??= createSolanaRpc(RPC_OVERRIDE || `${window.location.origin}/api/helius/rpc`) as KitRpc), []);
  const payer = wallet.address ? (wallet.address as Address) : null;

  const lock = useCallback(() => {
    vault.current?.wipe();
    vault.current = null;
    phrase.current = null;
    setInfo(null);
    setScreen({ k: "locked" });
    setPhraseIn("");
    setSaved(false);
    setAmount("");
    setReviewing(false);
    setError(null);
    reset();
  }, [reset]);
  useEffect(() => () => vault.current?.wipe(), []);

  const snapshot = useCallback(
    async (v: Vault, index: number): Promise<Info> => {
      const chain = vaultRpc(getRpc());
      const [state, reserve, walletSol, walletUsdc] = await Promise.all([
        v.read(chain),
        chain.rentExempt(WALLET_ACCOUNT_LEN),
        payer ? getRpc().getBalance(payer, { commitment: "confirmed" }).send().then((r) => BigInt(r.value)) : Promise.resolve(0n),
        payer ? ataOf(payer, USDC_MINT).then((a) => chain.getAccount(a)).then((a) => (a ? decodeTokenAmount(a.data) : 0n)) : Promise.resolve(0n),
      ]);
      const usdc = state.kind === "ready" ? (await v.tokens(chain, [USDC_MINT]))[0] : null;
      return { index, address: v.address, state, pending: v.pending(state), walletSol, reserve, usdc, walletUsdc };
    },
    [getRpc, payer],
  );

  const refresh = useCallback(async () => {
    const v = vault.current;
    if (!v || !info) return;
    setInfo(await snapshot(v, info.index));
  }, [info, snapshot]);

  /** Find this phrase's live vault, or the first never-used slot for a new one. */
  const open = useCallback(
    async (words: string) => {
      setBusy(true);
      setError(null);
      try {
        for (let i = 0; i < MAX_VAULTS; i++) {
          const v = await Vault.open(words, i, pins);
          const snap = await snapshot(v, i);
          const s = snap.state;
          if (s.kind === "ready" || (s.kind === "empty" && !s.used)) {
            vault.current?.wipe();
            vault.current = v;
            phrase.current = words;
            setInfo(snap);
            setTab(s.kind === "ready" && s.spendable > 0n ? "withdraw" : "deposit");
            setScreen({ k: "open" });
            setPhraseIn("");
            return;
          }
          v.wipe(); // closed or not ours: move to the next vault for this phrase
        }
        setError("This phrase has used all its vault slots.");
      } catch {
        setError("Couldn't reach the network to look up this vault. Try again.");
      } finally {
        setBusy(false);
      }
    },
    [snapshot],
  );

  const state = info?.state;
  const ready = state?.kind === "ready" ? state : null;
  const creating = state?.kind === "empty";
  const asset: Sym = creating ? "SOL" : sym; // a new vault is created with SOL; tokens come after
  const dec = DECIMALS[asset];
  const parsed = amount ? parseUnits(amount, dec) : null;
  const solMax = info ? (info.walletSol > FEE_BUFFER + (ready ? 0n : info.reserve) ? info.walletSol - FEE_BUFFER - (ready ? 0n : info.reserve) : 0n) : 0n;
  const walletMax = asset === "SOL" ? solMax : info?.walletUsdc ?? 0n;
  const vaultMax = asset === "SOL" ? ready?.spendable ?? 0n : info?.usdc?.amount ?? 0n;
  const usdcLeft = (info?.usdc?.amount ?? 0n) > 0n;
  const to = receiver.trim() || wallet.address || "";
  const toValid = isSolanaAddress(to) && to !== info?.address;

  const amountError = useMemo(() => {
    if (!amount || tab === "close") return null;
    if (parsed === null || parsed <= 0n) return "Enter more than zero";
    if (tab === "deposit" && parsed > walletMax) return "More than your wallet can send (fees stay behind)";
    if (tab === "withdraw" && ready && parsed > vaultMax) return "More than the vault can release";
    return null;
  }, [amount, parsed, tab, walletMax, vaultMax, ready]);

  const canReview =
    !!payer && !info?.pending &&
    (tab === "close" ? !!ready && toValid && !usdcLeft : tab === "deposit" ? (creating ? !amountError && (parsed === null || parsed >= 0n) : parsed !== null && parsed > 0n && !amountError) : !!ready && parsed !== null && parsed > 0n && !amountError && toValid);

  const send = useCallback(
    (
      label: string,
      build: (v: Vault, s: VaultState, p: Address, usdc: TokenHolding | null) => Instruction[] | Promise<Instruction[]>,
      /** optional setup transaction sent first (e.g. creating the receiver's USDC account) */
      prep?: (p: Address) => Promise<Instruction[] | null>,
    ) => {
      const v = vault.current;
      if (!v || !info || !payer) return;
      setDone(label);
      run(async (onStage) => {
        const chain = vaultRpc(getRpc());
        const setup = prep ? await prep(payer) : null;
        if (setup?.length) await sendVaultTx(getRpc(), payer, setup, wallet.signTransaction, onStage);
        // Re-read the chain right before signing: the current key must come from the chain, not from this screen.
        const fresh = await v.read(chain);
        const usdc = fresh.kind === "ready" ? (await v.tokens(chain, [USDC_MINT]))[0] : null;
        const r = await sendVaultTx(getRpc(), payer, await build(v, fresh, payer, usdc), wallet.signTransaction, onStage);
        const after = await snapshot(v, info.index);
        setInfo(after);
        setAmount("");
        setReceiver("");
        setReviewing(false);
        return r;
      }).catch(() => {});
    },
    [info, payer, run, getRpc, wallet.signTransaction, snapshot],
  );

  /** If `receiver` has no USDC account yet, the payer creates it in its own transaction first. */
  const usdcReceiverPrep = (receiver: Address) => async (p: Address) => {
    const exists = await vaultRpc(getRpc()).getAccount(await ataOf(receiver, USDC_MINT));
    return exists ? null : vault.current!.prepareReceiver(p, receiver, USDC_MINT);
  };
  const execute = () => {
    const amt = parsed ?? 0n;
    if (tab === "deposit") {
      if (asset === "USDC") send("Deposited.", (v, s, p) => v.depositToken(p, s, USDC_MINT, amt));
      else send(creating ? "Vault created." : "Deposited.", (v, s, p) => (s.kind === "empty" ? v.create(p, s, amt) : v.deposit(p, s, amt)));
    } else if (tab === "withdraw") {
      const dest = toAddress(to);
      if (asset === "USDC") send("Withdrawn.", (v, s, _p, usdc) => v.withdrawToken(s, usdc!, dest, amt), usdcReceiverPrep(dest));
      else send("Withdrawn.", (v, s) => v.withdraw(s, dest, amt));
    } else {
      send("Vault closed.", (v, s, _p, usdc) => v.close(s, toAddress(to), usdc ? [usdc] : []));
    }
  };
  const resend = (op: PinnedOp) => {
    const dest = toAddress(op.receiver);
    if (op.kind === "close") send("Vault closed.", (v, s, _p, usdc) => v.close(s, dest, usdc ? [usdc] : []));
    else if (op.kind === "withdraw-token") send("Withdrawn.", (v, s, _p, usdc) => v.withdrawToken(s, usdc!, dest, BigInt(op.lamports)), usdcReceiverPrep(dest));
    else send("Withdrawn.", (v, s) => v.withdraw(s, dest, BigInt(op.lamports)));
  };
  const opAmount = (op: PinnedOp) => (op.kind === "withdraw-token" ? `${formatUnits(BigInt(op.lamports), USDC.decimals, USDC.decimals)} USDC` : `${sol(BigInt(op.lamports))} SOL`);

  // ── screens ────────────────────────────────────────────────────────────
  let body: React.ReactNode;
  if (wallet.status !== "connected") {
    body = (
      <Gate icon={<KeyRound className="h-4 w-4" />} title="Connect a wallet" text="Your normal wallet pays the network fees and funds the vault. It can't open the vault — only your vault phrase can.">
        <Button onClick={wallet.openModal}>Connect wallet</Button>
      </Gate>
    );
  } else if (screen.k === "locked") {
    const valid = isMnemonic(phraseIn);
    body = (
      <div className="space-y-10">
        <Step n="01" label="New vault">
          <p className="max-w-md text-sm leading-relaxed text-fog">We&apos;ll generate a 24-word vault phrase in this tab. It is the only key to the vault. NUNYA never sees or stores it.</p>
          <Button className="mt-5" onClick={() => setScreen({ k: "backup", phrase: newMnemonic() })}>
            Create a vault phrase
          </Button>
        </Step>
        <Step n="02" label="Open an existing vault" htmlFor="qv-phrase">
          <textarea
            id="qv-phrase"
            value={phraseIn}
            onChange={(e) => setPhraseIn(e.target.value)}
            rows={3}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="none"
            placeholder="Enter your 24-word vault phrase"
            className="w-full resize-none rounded-2xl border border-line bg-white/[0.02] p-4 font-mono text-[13px] leading-relaxed text-bone placeholder:text-ash focus:border-lime/50 focus:outline-none"
          />
          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="font-mono text-[11px] text-smoke">{phraseIn && !valid ? <span className="text-danger">Not a valid phrase</span> : "Stays in this tab. Gone when you lock or close it."}</p>
            <Button onClick={() => open(normalize(phraseIn))} disabled={!valid || busy}>
              {busy ? "Looking up…" : "Open vault"}
            </Button>
          </div>
        </Step>
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    );
  } else if (screen.k === "backup") {
    body = (
      <div>
        <h3 className="text-3xl font-semibold tracking-[-0.04em]">Write these 24 words down.</h3>
        <p className="mt-3 max-w-lg text-sm leading-relaxed text-fog">On paper, in order. Anyone with them can empty the vault; without them nobody can, including you. They won&apos;t be shown again.</p>
        <ol className="mt-7 grid grid-cols-2 gap-x-6 gap-y-2 rounded-2xl border border-line bg-white/[0.02] p-5 font-mono text-[13px] sm:grid-cols-3" aria-label="Vault phrase">
          {screen.phrase.split(" ").map((w, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-5 text-right text-ash tabular">{i + 1}</span>
              <span className="text-bone">{w}</span>
            </li>
          ))}
        </ol>
        <label className="mt-6 flex cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#c6ff4a]" />
          <span className="text-fog">I wrote all 24 words down. I understand NUNYA can&apos;t recover them.</span>
        </label>
        {error && <p className="mt-4 text-sm text-danger">{error}</p>}
        <div className="mt-8 flex items-center justify-between">
          <button onClick={lock} className="font-mono text-[11px] uppercase tracking-[0.16em] text-smoke hover:text-bone">
            Cancel
          </button>
          <Button size="lg" onClick={() => open(screen.phrase)} disabled={!saved || busy}>
            {busy ? "Setting up…" : "Continue"}
          </Button>
        </div>
      </div>
    );
  } else if (!info) {
    body = null;
  } else if (tx.kind !== "idle") {
    body = (
      <TransactionStatus
        state={tx}
        stages={["preparing", "awaiting-signature", "broadcasting", "confirming"]}
        onReset={() => {
          reset();
          // A closed vault's keys are spent: move this phrase on to its next, unused vault.
          if (info.state.kind === "empty" && info.state.used && phrase.current) open(phrase.current);
          else refresh();
        }}
        onRetry={execute}
        successTitle={done}
        successBody={done === "Vault closed." ? "Everything was swept out. This vault's keys are spent; your phrase will open a fresh one next time." : "The vault moved on to its next one-time key."}
        resetLabel="Done"
      />
    );
  } else {
    const foreign = state?.kind === "foreign";
    body = (
      <div className="space-y-8">
        {/* summary */}
        <div className="rounded-2xl border border-line bg-white/[0.02] p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">In the vault · SOL</div>
              <div className="mt-2 text-[clamp(2.4rem,6vw,3.6rem)] font-semibold leading-none tracking-[-0.05em] tabular">{ready ? sol(ready.spendable) : "0"}</div>
              {ready && (info.usdc?.exists || (info.usdc?.amount ?? 0n) > 0n) && (
                <div className="mt-2 text-xl font-semibold tracking-[-0.03em] text-fog tabular">
                  + {formatUnits(info.usdc!.amount, USDC.decimals, 2)} <span className="font-mono text-[12px] text-smoke">USDC</span>
                </div>
              )}
              <div className="mt-2 font-mono text-[11.5px] text-lime">
                {ready ? `one-time key #${ready.child} is next` : creating ? "not created yet" : "not yours to open"}
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={refresh} className="rounded-full border border-line p-2 text-fog hover:text-bone" aria-label="Refresh vault">
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button onClick={lock} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] text-fog hover:text-bone">
                <Lock className="h-3.5 w-3.5" /> Lock
              </button>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <span className="font-mono text-[12px] text-fog">{shorten(info.address, 6, 6)}</span>
            <CopyButton value={info.address} label="Address" />
            <a href={explorerAddress(info.address)} target="_blank" rel="noreferrer noopener" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] text-fog hover:text-bone">
              Explorer <ArrowUpRight className="h-3 w-3" />
            </a>
            {ready && <span className="ml-auto font-mono text-[11px] text-smoke">+ {sol(ready.reserve)} reserve, returned when closed</span>}
          </div>
        </div>

        {foreign && (
          <Note tone="danger">This vault address exists on-chain but its key doesn&apos;t match your phrase. Don&apos;t send funds to it.</Note>
        )}

        {info.pending && (
          <Note tone="info">
            A {info.pending.kind === "close" ? "close" : `withdrawal of ${opAmount(info.pending)}`} to <span className="font-mono">{shorten(info.pending.receiver, 4, 4)}</span> is signed with this vault&apos;s current one-time key and waiting to land. Send it to continue.
            <Button size="sm" className="mt-3" onClick={() => resend(info.pending!)}>
              Send it again
            </Button>
          </Note>
        )}

        {!foreign && !info.pending && !reviewing && (
          <form
            className="space-y-8"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (canReview) setReviewing(true);
            }}
          >
            {ready && (
              <div className="inline-flex rounded-full border border-line p-1" role="tablist" aria-label="Vault action">
                {(["deposit", "withdraw", "close"] as Tab[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={tab === t}
                    onClick={() => {
                      setTab(t);
                      setAmount("");
                    }}
                    className={`rounded-full px-4 py-1.5 text-[13px] capitalize transition-colors ${tab === t ? "bg-lime text-ink" : "text-fog hover:text-bone"}`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}

            {tab !== "close" && (
              <Step n="01" label={creating ? "Create and fund the vault" : tab === "deposit" ? `Add ${asset} to the vault` : `Take ${asset} out`} htmlFor="qv-amount">
                {ready && (
                  <div className="mb-5 inline-flex rounded-full border border-line p-1" role="radiogroup" aria-label="Asset">
                    {(["SOL", "USDC"] as Sym[]).map((a) => (
                      <button
                        key={a}
                        type="button"
                        role="radio"
                        aria-checked={sym === a}
                        onClick={() => {
                          setSym(a);
                          setAmount("");
                        }}
                        className={`rounded-full px-3.5 py-1 font-mono text-[12px] transition-colors ${sym === a ? "bg-white/10 text-bone" : "text-smoke hover:text-bone"}`}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                )}
                <AmountInput
                  id="qv-amount"
                  value={amount}
                  onChange={setAmount}
                  decimals={dec}
                  symbol={asset}
                  max={tab === "deposit" ? walletMax : vaultMax}
                  maxLabel={tab === "deposit" ? (asset === "SOL" ? "Your wallet (minus fees)" : "Your wallet") : "In the vault"}
                  error={amountError}
                />
                {tab === "deposit" && ready && (
                  <p className="mt-4 text-[13px] leading-relaxed text-fog">
                    Getting paid privately?{" "}
                    <Link href={`/app/send?to=${info.address}&asset=${asset}`} className="text-bone underline decoration-line-strong underline-offset-4 hover:decoration-lime">
                      Move {asset} from your private balance into this vault
                    </Link>
                    .
                  </p>
                )}
                {creating && <p className="mt-4 text-[13px] leading-relaxed text-fog">Creating also sets aside {sol(info.reserve)} SOL as the account&apos;s reserve. You get it back when you close the vault.</p>}
              </Step>
            )}

            {tab !== "deposit" && ready && (
              <Step n={tab === "close" ? "01" : "02"} label={tab === "close" ? "Sweep everything to" : "Send it to"} htmlFor="qv-to">
                <input
                  id="qv-to"
                  value={receiver}
                  onChange={(e) => setReceiver(e.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder={wallet.address ? `${shorten(wallet.address, 6, 6)} (your connected wallet)` : "Solana address"}
                  className="w-full rounded-full border border-line bg-white/[0.02] px-5 py-3 font-mono text-[13px] text-bone placeholder:text-smoke focus:border-lime/50 focus:outline-none"
                />
                <p className="mt-3 font-mono text-[11px] text-smoke">{receiver && !toValid ? <span className="text-danger">Not a valid destination</span> : tab === "close" && usdcLeft ? <span className="text-amber">Withdraw the vault&apos;s USDC first, then close it.</span> : "Leave empty to use your connected wallet."}</p>
              </Step>
            )}

            <div className="flex flex-col-reverse items-stretch gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
              <p className="font-mono text-[11px] text-smoke">Review before anything is signed.</p>
              <Button type="submit" size="lg" disabled={!canReview}>
                Review
              </Button>
            </div>
          </form>
        )}

        {reviewing && !info.pending && (
          <div>
            <button onClick={() => setReviewing(false)} className="mb-6 font-mono text-[11px] uppercase tracking-[0.16em] text-smoke hover:text-bone">
              ← Edit
            </button>
            <h3 className="text-3xl font-semibold tracking-[-0.04em]">{tab === "deposit" ? (creating ? "Create this vault?" : "Deposit into the vault?") : tab === "withdraw" ? "Withdraw from the vault?" : "Close the vault?"}</h3>
            <dl className="mt-6 divide-y divide-line border-y border-line">
              {tab !== "close" && <PreviewRow k="Amount" v={<span className="tabular">{amount || "0"} {asset}</span>} />}
              {tab === "close" && ready && <PreviewRow k="Sweeps" v={<span className="tabular">{sol(ready.lamports)} SOL (balance + reserve)</span>} />}
              {tab === "deposit" ? <PreviewRow k="From" v={<span className="font-mono text-[13px]">{shorten(wallet.address ?? "", 6, 6)} (your wallet)</span>} /> : <PreviewRow k="To" v={<span className="font-mono text-[13px]">{shorten(to, 6, 6)}</span>} />}
              <PreviewRow k="Vault" v={<span className="font-mono text-[13px]">{shorten(info.address, 6, 6)}</span>} />
              {tab === "withdraw" && asset === "USDC" && <PreviewRow k="Setup" v={<span className="text-fog">If the destination has no USDC account yet, your wallet creates it first (one extra approval).</span>} />}
              <PreviewRow k="Signed by" v={tab === "deposit" && !creating ? <span className="text-fog">Your wallet only (deposits need no vault key)</span> : <span>One-time key #{creating ? 0 : ready?.child} <span className="text-fog">· hash-based</span></span>} />
              <PreviewRow k="Visible" v={<span className="text-fog">Public on-chain: amount, vault address and {tab === "deposit" ? "your wallet" : "destination"}.</span>} />
            </dl>
            {tab !== "deposit" && (
              <Note tone="info">This {tab === "close" ? "close" : "withdrawal"} is bound to the vault&apos;s current one-time key. If the network drops it, you can send the same one again from here.</Note>
            )}
            <div className="mt-8 flex justify-end">
              <Button size="lg" magnetic onClick={execute}>
                Confirm &amp; sign
              </Button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="surface grid overflow-hidden rounded-[28px] xl:grid-cols-[1.25fr_1fr]">
      <div className="p-5 sm:p-8">{body}</div>
      <aside className="border-t border-line bg-ink/60 p-5 sm:p-8 xl:border-l xl:border-t-0" aria-label="How the vault resists quantum attacks">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-lime">Post-quantum by construction</div>
        <ul className="mt-5 space-y-5 text-sm leading-relaxed">
          <Li ok title="Shor-proof signing">
            Solana wallets sign with Ed25519, an elliptic curve that Shor&apos;s algorithm solves on a large quantum computer. The vault signs with Winternitz one-time signatures built from SHA-256 alone. There is no curve to solve, and the best quantum attack on a hash, Grover&apos;s search, only weakens it.
          </Li>
          <Li ok title="One key, one signature">
            Every withdrawal is signed by a key that exists for that spend only. The signature commits to the amount, the destination and the next key in the chain, then the key is retired. A recorded signature is worthless to replay, even to a quantum attacker.
          </Li>
          <Li ok title="Verified by Solana itself">
            The vault is an on-chain account that no wallet key can sign for. Validators recompute thousands of SHA-256 steps to check each spend. No valid hash signature, no movement.
          </Li>
          <Li ok title="Keys from entropy, not your wallet">
            The vault&apos;s keys derive from a 24-word phrase generated in this tab, never from your wallet. Breaking your wallet reveals nothing about the vault. The phrase is never stored or sent.
          </Li>
        </ul>
        <div className="mt-8 font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">How it behaves</div>
        <ul className="mt-5 space-y-4 text-sm leading-relaxed">
          <Li>Transparent by design: deposits, withdrawals and the balance are verifiable on-chain by anyone.</Li>
          <Li>Withdraw any time, to any Solana address. Your connected wallet only pays the network fee.</Li>
        </ul>
        <a href="/verify" className="mt-8 inline-flex items-center gap-1.5 text-sm text-fog underline decoration-line-strong underline-offset-4 hover:text-bone hover:decoration-lime">
          Verify it yourself: the code, the program, the transactions <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
        </a>
      </aside>
    </div>
  );
}

function Gate({ icon, title, text, children }: { icon: React.ReactNode; title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-4 py-6">
      <span className="flex h-10 w-10 items-center justify-center rounded-full border border-line text-lime">{icon}</span>
      <div>
        <div className="text-xl font-semibold tracking-[-0.03em]">{title}</div>
        <p className="mt-1 max-w-md text-sm leading-relaxed text-fog">{text}</p>
      </div>
      {children}
    </div>
  );
}
function Note({ tone, children }: { tone: "info" | "danger"; children: React.ReactNode }) {
  return (
    <div className={`mt-6 flex gap-3 rounded-xl border p-4 text-sm leading-relaxed ${tone === "info" ? "border-lime/20 bg-lime/[0.03] text-fog" : "border-danger/30 bg-danger/[0.05] text-bone"}`}>
      {tone === "info" ? <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-lime" aria-hidden /> : <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />}
      <div>{children}</div>
    </div>
  );
}
function Li({ ok, title, children }: { ok?: boolean; title?: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      {ok ? <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-lime" aria-hidden /> : <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-smoke" aria-hidden />}
      <span className="text-fog">
        {title && <span className="mb-1 block font-medium text-bone">{title}</span>}
        {children}
      </span>
    </li>
  );
}
