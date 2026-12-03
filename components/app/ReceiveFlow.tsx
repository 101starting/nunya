"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import QRCode from "qrcode";
import { ArrowUpRight } from "lucide-react";
import { useWallet } from "@/components/providers/WalletProvider";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { Button } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { TransactionStatus } from "./TransactionStatus";
import { useTxRunner } from "./useTxRunner";
import type { LensState } from "./SendFlow";
import { explorerAddress, NETWORK, NETWORK_LABEL, PROGRAMS } from "@/lib/config";
import { shorten } from "@/lib/format";
import { EASE_OUT } from "@/lib/motion";

const USDC = NETWORK === "mainnet" ? "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" : "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU";
const REQUESTS = [
  { id: "any", label: "Any asset" },
  { id: "sol", label: "SOL" },
  { id: "usdc", label: "USDC" },
] as const;

export function ReceiveFlow({ onLens }: { onLens: (l: LensState) => void }) {
  const wallet = useWallet();
  const p = usePrivacy();
  const { state, run, reset } = useTxRunner();
  const [req, setReq] = useState<(typeof REQUESTS)[number]["id"]>("any");
  const [svg, setSvg] = useState<string | null>(null);

  const address = wallet.address;
  // Solana Pay transfer-request URI (public send). Private senders only need the address.
  const uri = address ? (req === "any" ? address : req === "sol" ? `solana:${address}` : `solana:${address}?spl-token=${USDC}`) : null;

  useEffect(() => {
    onLens({ mode: "receive", amount: "0", symbol: "", recipient: address ?? "", sender: null });
  }, [address, onLens]);

  useEffect(() => {
    if (!uri) return setSvg(null);
    QRCode.toString(uri, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#ECEFE8", light: "#00000000" } })
      .then(setSvg)
      .catch(() => setSvg(null));
  }, [uri]);

  if (!address) {
    return (
      <div className="flex flex-col items-center py-10 text-center">
        <div className="relative h-40 w-40 rounded-3xl border border-dashed border-line-strong">
          <div className="absolute inset-6 grid grid-cols-5 gap-1.5 opacity-[0.12]" aria-hidden>
            {Array.from({ length: 25 }).map((_, i) => (
              <span key={i} className="rounded-[3px] bg-bone" />
            ))}
          </div>
        </div>
        <h3 className="mt-8 text-2xl font-semibold tracking-[-0.03em]">Nothing to show. Yet.</h3>
        <p className="mt-2 max-w-sm text-sm text-fog">Connect a wallet and we&apos;ll show its real address and QR. We don&apos;t do placeholder addresses.</p>
        <Button className="mt-6" onClick={wallet.openModal}>
          Connect wallet
        </Button>
      </div>
    );
  }

  if (state.kind !== "idle") {
    return (
      <TransactionStatus
        state={state}
        stages={["preparing", "awaiting-signature", "broadcasting", "confirming"]}
        onRetry={() => run((s) => p.register(s))}
        onReset={reset}
        resetLabel="Done"
        successTitle="You're on the list."
        successBody="Your address now resolves to your private wallet. Senders using Helius Privacy can reach you confidentially."
      />
    );
  }

  return (
    <div className="grid gap-8 sm:grid-cols-[auto_1fr] sm:items-start lg:grid-cols-1 xl:grid-cols-[auto_1fr]">
      <motion.div
        className="relative mx-auto w-[220px] rounded-3xl border border-line bg-ink p-5"
        initial={{ clipPath: "inset(0 0 100% 0 round 24px)" }}
        animate={{ clipPath: "inset(0 0 0% 0 round 24px)" }}
        transition={{ duration: 0.9, ease: EASE_OUT }}
      >
        <div className="aspect-square w-full [&>svg]:h-full [&>svg]:w-full" aria-label={`QR code for ${uri}`} role="img" dangerouslySetInnerHTML={svg ? { __html: svg } : undefined} />
        <motion.span
          className="pointer-events-none absolute inset-x-5 top-5 h-px bg-lime shadow-[0_0_12px_2px_rgba(198,255,74,.6)]"
          initial={{ y: 0, opacity: 1 }}
          animate={{ y: 180, opacity: 0 }}
          transition={{ duration: 1.1, ease: EASE_OUT }}
          aria-hidden
        />
        <div className="mt-4 text-center font-mono text-[10px] uppercase tracking-[0.18em] text-smoke">{req === "any" ? "address only" : "solana pay request"}</div>
      </motion.div>

      <div>
        <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-smoke">Your address · {NETWORK_LABEL}</div>
        <div className="mt-2 break-all font-mono text-[15px] leading-relaxed text-bone">{address}</div>
        <div className="mt-4 flex flex-wrap gap-2">
          <CopyButton value={address} label="Copy address" />
          <a href={explorerAddress(address)} target="_blank" rel="noreferrer noopener" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] text-fog hover:border-line-strong hover:text-bone">
            Explorer <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </div>

        <div className="mt-6" role="radiogroup" aria-label="QR request type">
          <div className="inline-flex rounded-full border border-line p-1">
            {REQUESTS.map((r) => (
              <button
                key={r.id}
                role="radio"
                aria-checked={req === r.id}
                onClick={() => setReq(r.id)}
                className={`relative whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] transition-colors ${req === r.id ? "text-ink" : "text-fog hover:text-bone"}`}
              >
                {req === r.id && <motion.span layoutId="req-pill" className="absolute inset-0 rounded-full bg-lime" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                <span className="relative">{r.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 border-t border-line pt-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[15px] font-medium">Private receiving</div>
              <div className="mt-0.5 font-mono text-[11.5px] text-smoke">
                {p.status === "ready"
                  ? p.registered
                    ? "Registered · confidential transfers can reach you"
                    : "Not registered · senders can only withdraw to you publicly"
                  : p.status === "unconfigured"
                    ? "Registry unavailable right now"
                    : "Unlock to check and register"}
              </div>
            </div>
            {p.status === "ready" && p.registered === false && (
              <Button size="sm" onClick={() => run((s) => p.register(s))}>
                Register
              </Button>
            )}
          </div>
          <ol className="mt-5 space-y-2.5 text-[13px] leading-relaxed text-fog">
            <li className="flex gap-3">
              <span className="font-mono text-lime">1</span>
              <span>Registering publishes your public viewing and nullifier keys to the onchain registry ({shorten(PROGRAMS.registry)}). One-time, small rent cost. It&apos;s public that you <em>can</em> receive privately.</span>
            </li>
            <li className="flex gap-3">
              <span className="font-mono text-lime">2</span>
              <span>Senders use this same address. Their app looks it up and encrypts the asset and amount to your keys.</span>
            </li>
            <li className="flex gap-3">
              <span className="font-mono text-lime">3</span>
              <span>Unlock and sync here to decrypt what arrived. A regular wallet send to this address is a normal public transfer.</span>
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
}
