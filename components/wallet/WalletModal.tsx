"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight, Loader2, X } from "lucide-react";
import { useWallet } from "@/components/providers/WalletProvider";
import { NETWORK_LABEL } from "@/lib/config";
import { EASE_OUT } from "@/lib/motion";
import { Label } from "@/components/ui/Label";
import { BURNER_NAME, burnerAvailable, enableBurner } from "@/lib/wallet/burner";

export function WalletModal() {
  const { modalOpen, closeModal, wallets, connect, error, status } = useWallet();
  const [pending, setPending] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!modalOpen) return;
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeModal();
      if (e.key === "Tab" && dialogRef.current) {
        const f = dialogRef.current.querySelectorAll<HTMLElement>("button, a[href]");
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    setTimeout(() => dialogRef.current?.querySelector<HTMLElement>("button")?.focus(), 50);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [modalOpen, closeModal]);

  useEffect(() => {
    if (status !== "connecting") setPending(null);
  }, [status]);

  return (
    <AnimatePresence>
      {modalOpen && (
        <motion.div
          className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
        >
          <button aria-label="Close" className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={closeModal} tabIndex={-1} />
          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="wallet-title"
            className="surface relative m-3 w-full max-w-[420px] overflow-hidden rounded-[22px] p-6"
            initial={{ y: 30, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 20, opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.45, ease: EASE_OUT }}
          >
            <div className="pointer-events-none absolute -top-24 left-1/2 h-48 w-72 -translate-x-1/2 rounded-full bg-lime/10 blur-3xl" />
            <div className="relative flex items-start justify-between">
              <div>
                <Label dot>{NETWORK_LABEL} · Wallet Standard</Label>
                <h2 id="wallet-title" className="mt-3 text-2xl font-semibold tracking-[-0.03em]">
                  Pick your wallet.
                </h2>
                <p className="mt-1.5 text-sm text-fog">We never see your keys. You sign everything.</p>
              </div>
              <button onClick={closeModal} className="rounded-full p-2 text-smoke hover:bg-white/5 hover:text-bone" aria-label="Close dialog">
                <X className="h-4 w-4" />
              </button>
            </div>

            <ul className="relative mt-6 space-y-2">
              {wallets.length === 0 && (
                <li className="rounded-2xl border border-dashed border-line-strong p-5 text-sm text-fog">
                  No Solana wallet detected in this browser. Install one that supports the Wallet Standard and
                  message signing, then reload.
                  <div className="mt-3 flex flex-wrap gap-3 text-[13px]">
                    {[
                      ["Phantom", "https://phantom.com/download"],
                      ["Solflare", "https://solflare.com/download"],
                      ["Backpack", "https://backpack.app/download"],
                    ].map(([n, u]) => (
                      <a key={n} href={u} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-bone underline decoration-line-strong underline-offset-4 hover:decoration-lime">
                        {n} <ArrowUpRight className="h-3 w-3" />
                      </a>
                    ))}
                  </div>
                </li>
              )}
              {wallets.map((w, i) => (
                <motion.li key={w.name} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i + 0.1, ease: EASE_OUT }}>
                  <button
                    disabled={status === "connecting"}
                    onClick={() => {
                      setPending(w.name);
                      connect(w.name).catch(() => {});
                    }}
                    className="group flex w-full items-center gap-4 rounded-2xl border border-line bg-white/[0.02] px-4 py-3.5 text-left transition-colors hover:border-lime/40 hover:bg-lime/[0.04] disabled:opacity-50"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={w.icon} alt="" className="h-9 w-9 rounded-xl" />
                    <span className="flex-1">
                      <span className="block font-medium">{w.name}</span>
                      <span className="block font-mono text-[11px] text-smoke">
                        {!w.supportsChain ? `no ${NETWORK_LABEL.toLowerCase()} support advertised` : !w.canSignMessage ? "can't sign messages — private wallet unsupported" : "detected"}
                      </span>
                    </span>
                    {pending === w.name ? (
                      <Loader2 className="h-4 w-4 animate-spin text-lime" />
                    ) : (
                      <span className="font-mono text-[11px] text-smoke transition-colors group-hover:text-lime">CONNECT →</span>
                    )}
                  </button>
                </motion.li>
              ))}
            </ul>
            {burnerAvailable() && !wallets.some((w) => w.name === BURNER_NAME) && (
              <button
                disabled={status === "connecting" || pending === BURNER_NAME}
                onClick={async () => {
                  setPending(BURNER_NAME);
                  try {
                    await enableBurner();
                    // The provider picks the new wallet up on its next render; retry briefly.
                    for (let i = 0; i < 20; i++) {
                      try {
                        await connect(BURNER_NAME);
                        return;
                      } catch {
                        await new Promise((res) => setTimeout(res, 100));
                      }
                    }
                  } finally {
                    setPending(null);
                  }
                }}
                className="relative mt-3 flex w-full items-center gap-4 rounded-2xl border border-dashed border-line-strong px-4 py-3.5 text-left transition-colors hover:border-lime/40 disabled:opacity-50"
              >
                <span className="flex-1">
                  <span className="block text-[14px] font-medium">No wallet? Use a devnet burner</span>
                  <span className="block text-[12px] text-smoke">A throwaway test key for this tab only. Devnet SOL, never real funds.</span>
                </span>
                {pending === BURNER_NAME ? <Loader2 className="h-4 w-4 animate-spin text-lime" /> : <span className="font-mono text-[11px] text-smoke">TRY →</span>}
              </button>
            )}
            {error && (
              <p role="alert" className="relative mt-4 text-sm text-danger">
                {error}
              </p>
            )}
            <p className="relative mt-6 border-t border-line pt-4 text-xs leading-relaxed text-smoke">
              Connecting shares only your public address. Unlocking a private balance later asks for one message
              signature — no transaction, no fee.
            </p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
