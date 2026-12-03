"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Copy, LogOut } from "lucide-react";
import { useWallet } from "@/components/providers/WalletProvider";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { shorten, formatUnits } from "@/lib/format";
import { explorerAddress } from "@/lib/config";
import { Button } from "@/components/ui/Button";
import { BURNER_NAME, FAUCETS, forgetBurner, requestDevnetAirdrop } from "@/lib/wallet/burner";
import { EASE_OUT } from "@/lib/motion";

export function WalletButton({ compact = false }: { compact?: boolean }) {
  const { status, address, walletIcon, walletName, openModal, disconnect, chainSupported } = useWallet();
  const { publicSol, status: privacyStatus, refresh } = usePrivacy();
  const [open, setOpen] = useState(false);
  const [drop, setDrop] = useState<string | null>(null);
  const [faucetDown, setFaucetDown] = useState(false);
  const isBurner = walletName === BURNER_NAME;
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (status !== "connected" || !address) {
    return (
      <Button size="sm" variant="primary" onClick={openModal} disabled={status === "connecting"}>
        {status === "connecting" ? "Connecting…" : compact ? "Connect" : "Connect wallet"}
      </Button>
    );
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex h-9 items-center gap-2 rounded-full border border-line-strong bg-white/[0.03] pl-1.5 pr-3.5 text-[13px] transition-colors hover:border-bone/30"
      >
        {walletIcon && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={walletIcon} alt="" className="h-6 w-6 rounded-full" />
        )}
        <span className="font-mono tracking-tight">{shorten(address)}</span>
        <span className={`h-1.5 w-1.5 rounded-full ${privacyStatus === "ready" ? "bg-lime" : "bg-smoke"}`} aria-hidden />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.25, ease: EASE_OUT }}
            className="surface absolute right-0 top-11 z-50 w-64 origin-top-right rounded-2xl p-2"
          >
            <div className="px-3 py-2.5">
              <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-smoke">{walletName}</div>
              <div className="mt-1 font-mono text-[13px] text-bone">{shorten(address, 6, 6)}</div>
              <div className="mt-2 font-mono text-[12px] text-fog">
                Public: {publicSol === null ? "—" : `${formatUnits(publicSol, 9, 4)} SOL`}
              </div>
              {!chainSupported && <div className="mt-2 text-xs text-amber">This wallet doesn&apos;t advertise this network.</div>}
              {isBurner && <div className="mt-2 text-xs text-amber">Devnet burner — test funds only, gone when this tab closes.</div>}
            </div>
            {isBurner && (
              <button
                role="menuitem"
                onClick={async () => {
                  setDrop("Requesting…");
                  try {
                    await requestDevnetAirdrop(address);
                    setDrop("1 SOL on its way");
                    setTimeout(() => refresh(), 4000);
                  } catch {
                    setDrop("Airdrop refused");
                    setFaucetDown(true);
                  }
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-fog hover:bg-white/5 hover:text-bone"
              >
                <span className="h-3.5 w-3.5 text-center leading-none text-lime">◎</span> {drop ?? "Get 1 devnet SOL"}
              </button>
            )}
            {isBurner && faucetDown && (
              <div className="px-3 pb-2 text-[12px] leading-relaxed text-smoke">
                Faucets are rate-limited. Copy your address and use{" "}
                <a href={FAUCETS.solana} target="_blank" rel="noreferrer noopener" className="text-fog underline underline-offset-2 hover:text-bone">
                  faucet.solana.com
                </a>{" "}
                or the{" "}
                <a href={FAUCETS.helius} target="_blank" rel="noreferrer noopener" className="text-fog underline underline-offset-2 hover:text-bone">
                  Helius faucet
                </a>
                .
              </div>
            )}
            <div className="my-1 h-px bg-line" />
            <button role="menuitem" onClick={() => navigator.clipboard.writeText(address).catch(() => {})} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-fog hover:bg-white/5 hover:text-bone">
              <Copy className="h-3.5 w-3.5" /> Copy address
            </button>
            <a role="menuitem" href={explorerAddress(address)} target="_blank" rel="noreferrer noopener" className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-fog hover:bg-white/5 hover:text-bone">
              <ArrowUpRight className="h-3.5 w-3.5" /> View on explorer
            </a>
            <button
              role="menuitem"
              onClick={() => {
                setOpen(false);
                if (isBurner) forgetBurner();
                disconnect();
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-fog hover:bg-white/5 hover:text-danger"
            >
              <LogOut className="h-3.5 w-3.5" /> Disconnect
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
