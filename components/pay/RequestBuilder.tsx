"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import QRCode from "qrcode";
import { ArrowUpRight, Link2, Share2, ShieldAlert, TriangleAlert } from "lucide-react";
import { useWallet } from "@/components/providers/WalletProvider";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { AmountInput, TokenSelector } from "@/components/app/inputs";
import { Step } from "@/components/app/SendFlow";
import { CopyButton } from "@/components/ui/CopyButton";
import { Button } from "@/components/ui/Button";
import { PayCard, type RegistryState } from "./PayCard";
import { ASSETS, assetByMint } from "@/lib/assets";
import { buildPayUrl, LIMITS } from "@/lib/paylink";
import { isSolanaAddress, parseUnits, shorten } from "@/lib/format";
import { EASE_OUT } from "@/lib/motion";

// Links made this session. Memory only — a privacy app shouldn't keep a ledger of your invoices in localStorage.
const sessionLinks: { url: string; summary: string; at: number }[] = [];

export function RequestBuilder() {
  const wallet = useWallet();
  const p = usePrivacy();
  const [to, setTo] = useState("");
  const [mint, setMint] = useState(ASSETS[0].mint);
  const [fixed, setFixed] = useState(true);
  const [amount, setAmount] = useState("");
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  const [registry, setRegistry] = useState<RegistryState>("unknown");
  const [qr, setQr] = useState<string | null>(null);
  const [, bump] = useState(0);
  const [origin, setOrigin] = useState("");
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    setCanShare(typeof navigator.share === "function");
  }, []);
  // Default the payee to the connected wallet.
  useEffect(() => {
    if (wallet.address && !to) setTo(wallet.address);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet.address]);

  const asset = assetByMint(mint) ?? ASSETS[0];
  const toValid = isSolanaAddress(to);
  const parsed = amount ? parseUnits(amount, asset.decimals) : null;
  const amountError = fixed && amount ? (parsed === null ? `Max ${asset.decimals} decimals` : parsed <= 0n ? "Enter more than zero" : null) : null;
  const ready = toValid && (!fixed || (parsed !== null && parsed > 0n && !amountError));

  // How will payers reach this address?
  useEffect(() => {
    if (!toValid) return setRegistry("unknown");
    let alive = true;
    setRegistry("checking");
    const t = setTimeout(async () => {
      const r = await p.checkRecipient(to);
      if (alive) setRegistry(r === null ? "unknown" : r ? "registered" : "unregistered");
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to, toValid, p.registered, p.status]);

  const url = useMemo(
    () =>
      ready && origin
        ? buildPayUrl(origin, { to, asset, ...(fixed && amount ? { amount: amount.replace(/\.$/, "") } : {}), ...(label.trim() ? { label: label.trim() } : {}), ...(note.trim() ? { note: note.trim() } : {}) })
        : null,
    [ready, origin, to, asset, fixed, amount, label, note],
  );

  useEffect(() => {
    if (!url) return setQr(null);
    QRCode.toString(url, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#ECEFE8", light: "#00000000" } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [url]);

  const remember = () => {
    if (!url || sessionLinks.some((l) => l.url === url)) return;
    sessionLinks.unshift({ url, summary: `${fixed && amount ? `${amount} ${asset.symbol}` : `Any ${asset.symbol}`}${label ? ` · ${label}` : ""}`, at: Date.now() });
    sessionLinks.splice(6);
    bump((x) => x + 1);
  };

  const isSelf = wallet.address && to === wallet.address;

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
      <section className="surface rounded-[28px] p-5 sm:p-8" aria-label="Request details">
        <form className="space-y-8" onSubmit={(e) => e.preventDefault()} noValidate>
          <Step n="01" label="Who gets paid" htmlFor="req-to">
            <div className={`flex items-center gap-2 rounded-2xl border bg-white/[0.02] px-4 py-3 transition-colors focus-within:border-lime/50 ${to && !toValid ? "border-danger/50" : "border-line"}`}>
              <input
                id="req-to"
                value={to}
                onChange={(e) => setTo(e.target.value.trim())}
                placeholder="Solana address"
                spellCheck={false}
                autoComplete="off"
                aria-invalid={Boolean(to && !toValid)}
                className="min-w-0 flex-1 bg-transparent font-mono text-[14px] text-bone placeholder:text-ash focus:outline-none focus-visible:outline-none"
              />
              {wallet.address && to !== wallet.address && (
                <button type="button" onClick={() => setTo(wallet.address!)} className="shrink-0 rounded-full border border-line px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.12em] text-fog hover:text-bone">
                  Use mine
                </button>
              )}
            </div>
            <p className="mt-2 font-mono text-[11.5px] text-smoke">
              {to && !toValid ? <span className="text-danger">Not a valid Solana address</span> : isSelf ? "Your connected wallet." : wallet.address ? "Someone else's address — handy for teams." : "Connect to fill this in, or paste any address."}
            </p>
          </Step>

          <Step n="02" label="How much">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <TokenSelector assets={ASSETS.map((a) => ({ mint: a.mint, symbol: a.symbol, decimals: a.decimals, amount: 0n }))} value={mint} onChange={setMint} balanceLabel="asset" />
              <div className="inline-flex rounded-full border border-line p-1" role="radiogroup" aria-label="Amount type">
                {[
                  { v: true, l: "Fixed amount" },
                  { v: false, l: "Payer chooses" },
                ].map((o) => (
                  <button key={o.l} type="button" role="radio" aria-checked={fixed === o.v} onClick={() => setFixed(o.v)} className={`relative rounded-full px-3.5 py-1.5 text-[13px] transition-colors ${fixed === o.v ? "text-ink" : "text-fog hover:text-bone"}`}>
                    {fixed === o.v && <motion.span layoutId="amt-mode" className="absolute inset-0 rounded-full bg-lime" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                    <span className="relative">{o.l}</span>
                  </button>
                ))}
              </div>
            </div>
            <AnimatePresence initial={false}>
              {fixed && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: EASE_OUT }} className="overflow-hidden">
                  <div className="pt-5">
                    <AmountInput id="req-amount" value={amount} onChange={setAmount} decimals={asset.decimals} symbol={asset.symbol} max={null} maxLabel="" error={amountError} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </Step>

          <Step n="03" label="Context (optional)">
            <div className="grid gap-3">
              <Field id="req-label" label="From" hint={`Shown as “… is asking for”. ${LIMITS.label} chars.`} value={label} onChange={setLabel} max={LIMITS.label} placeholder="Studio Nine" />
              <Field id="req-note" label="Note" hint={`What it's for. ${LIMITS.note} chars.`} value={note} onChange={setNote} max={LIMITS.note} placeholder="Logo work, round two" area />
            </div>
          </Step>

          <div className="rounded-2xl border border-line bg-white/[0.02] p-4 text-[13px] leading-relaxed text-fog">
            <div className="mb-1 flex items-center gap-2 font-medium text-bone">
              <ShieldAlert className="h-4 w-4 text-lime" /> What&apos;s in the link
            </div>
            Everything sits after the <code className="font-mono text-bone">#</code>, which browsers never send to a server — not ours, not
            Vercel&apos;s. But anyone holding the link can read the amount and note, so share it the way you&apos;d share an invoice.
            The note never goes onchain.
          </div>
        </form>
      </section>

      <aside className="space-y-5 xl:sticky xl:top-24 xl:self-start" aria-label="Preview and share">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.2em] text-smoke">What your payer sees</div>
        <PayCard to={toValid ? to : ""} asset={asset} amount={fixed ? amount || "0" : undefined} label={label.trim() || undefined} note={note.trim() || undefined} registry={toValid ? registry : "unknown"} />

        {registry === "unregistered" && (
          <div className="flex gap-3 rounded-2xl border border-amber/25 bg-amber/[0.04] p-4 text-[13px] text-fog">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber" />
            <div>
              This address can only be paid publicly — amount and asset will be visible.{" "}
              {isSelf ? (
                <Link href="/app/receive" className="text-bone underline decoration-line-strong underline-offset-4 hover:decoration-lime">
                  Register your private wallet
                </Link>
              ) : (
                "Ask them to register a private wallet first."
              )}
            </div>
          </div>
        )}

        <div className="surface rounded-[24px] p-5">
          <AnimatePresence mode="wait" initial={false}>
            {url ? (
              <motion.div key="ready" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease: EASE_OUT }}>
                <div className="flex gap-4">
                  <motion.div
                    className="h-28 w-28 shrink-0 rounded-xl border border-line bg-ink p-2 [&>svg]:h-full [&>svg]:w-full"
                    initial={{ clipPath: "inset(0 0 100% 0 round 12px)" }}
                    animate={{ clipPath: "inset(0 0 0% 0 round 12px)" }}
                    transition={{ duration: 0.7, ease: EASE_OUT }}
                    role="img"
                    aria-label="QR code for the payment link"
                    dangerouslySetInnerHTML={qr ? { __html: qr } : undefined}
                  />
                  <div className="min-w-0">
                    <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Your link</div>
                    <p className="mt-1.5 line-clamp-3 break-all font-mono text-[12px] leading-relaxed text-fog">{url}</p>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2" onClick={remember}>
                  <CopyButton value={url} label="Copy link" />
                  {canShare && (
                    <button
                      type="button"
                      onClick={() => navigator.share({ title: "Payment request", text: label ? `${label} is asking for a payment` : "Payment request", url }).catch(() => {})}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] text-fog hover:border-line-strong hover:text-bone"
                    >
                      <Share2 className="h-3.5 w-3.5" /> Share
                    </button>
                  )}
                  <a href={url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] text-fog hover:border-line-strong hover:text-bone">
                    Open <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                </div>
              </motion.div>
            ) : (
              <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-3 py-2 text-sm text-smoke">
                <Link2 className="h-4 w-4" />
                {!toValid ? "Add a valid address to generate the link." : "Add an amount, or let the payer choose."}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {sessionLinks.length > 0 && (
          <div>
            <div className="mb-2 font-mono text-[10.5px] uppercase tracking-[0.2em] text-smoke">Made this session</div>
            <ul className="divide-y divide-line rounded-2xl border border-line">
              {sessionLinks.map((l) => (
                <li key={l.url} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
                  <span className="truncate text-fog">{l.summary}</span>
                  <CopyButton value={l.url} label="Copy" />
                </li>
              ))}
            </ul>
          </div>
        )}
        {!wallet.address && (
          <Button variant="quiet" className="w-full" onClick={wallet.openModal}>
            Connect wallet to request for yourself
          </Button>
        )}
        {toValid && <p className="text-center font-mono text-[11px] text-ash">Pays {shorten(to, 6, 6)} · nothing is stored</p>}
      </aside>
    </div>
  );
}

function Field({
  id,
  label,
  hint,
  value,
  onChange,
  max,
  placeholder,
  area,
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  max: number;
  placeholder: string;
  area?: boolean;
}) {
  const common = {
    id,
    value,
    maxLength: max,
    placeholder,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
    className: "w-full resize-none bg-transparent text-[15px] text-bone placeholder:text-ash focus:outline-none focus-visible:outline-none",
    "aria-describedby": `${id}-hint`,
  };
  return (
    <label htmlFor={id} className="block rounded-2xl border border-line bg-white/[0.02] px-4 py-3 transition-colors focus-within:border-lime/50">
      <span className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.16em] text-smoke">
        {label}
        <span className="tabular text-ash">
          {value.length}/{max}
        </span>
      </span>
      {area ? <textarea rows={2} {...common} className={`${common.className} mt-1`} /> : <input {...common} className={`${common.className} mt-1`} />}
      <span id={`${id}-hint`} className="sr-only">
        {hint}
      </span>
    </label>
  );
}
