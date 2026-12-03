"use client";

import { AnimatePresence, motion } from "motion/react";
import { KeyRound, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { useWallet } from "@/components/providers/WalletProvider";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { Button } from "@/components/ui/Button";
import { EASE_OUT } from "@/lib/motion";
import { LINKS, NETWORK_LABEL } from "@/lib/config";

/** The single strip at the top of the app panel that says what is (and isn't) possible right now. */
export function AccessGate() {
  const wallet = useWallet();
  const p = usePrivacy();

  let content: React.ReactNode;
  let key: string = p.status;

  if (wallet.status !== "connected") {
    key = "disconnected";
    content = (
      <Row
        title="No wallet, no business."
        body="Connect a Solana wallet to send, fund or receive. Nothing is signed until you approve it."
        action={<Button size="sm" onClick={wallet.openModal}>Connect wallet</Button>}
      />
    );
  } else if (p.status === "unconfigured") {
    content = <Row icon={<TriangleAlert className="h-4 w-4" />} title="Unavailable right now" body="Private transactions are unavailable right now. Try again shortly." />;
  } else if (p.status === "loading") {
    content = <Row icon={<Loader2 className="h-4 w-4 animate-spin" />} title="Loading the privacy SDK…" body="Zero-knowledge plumbing, warming up." />;
  } else if (p.status === "locked" || p.status === "unlocking") {
    content = (
      <Row
        icon={<KeyRound className="h-4 w-4" />}
        title="Unlock your private balance"
        body={
          <>
            One message signature derives your viewing and nullifier keys in this tab. No transaction, no fee, nothing
            stored. Only sign this on apps you trust — whoever holds it can read your private history.{" "}
            <a href={LINKS.walletGuide} target="_blank" rel="noreferrer noopener" className="text-bone underline decoration-line-strong underline-offset-4 hover:decoration-lime">
              Spec
            </a>
          </>
        }
        action={
          <Button size="sm" onClick={() => p.unlock().catch(() => {})} disabled={p.status === "unlocking"}>
            {p.status === "unlocking" ? "Check wallet…" : "Unlock"}
          </Button>
        }
        error={p.error}
      />
    );
  } else if (p.status === "error") {
    content = <Row tone="danger" icon={<TriangleAlert className="h-4 w-4" />} title="Privacy SDK unavailable" body={p.error ?? "Unknown error."} />;
  } else if (p.status === "ready") {
    content = (
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 font-mono text-[11.5px] uppercase tracking-[0.14em] text-fog">
          <span className="h-1.5 w-1.5 rounded-full bg-lime" aria-hidden />
          Private wallet unlocked
          <span className="text-ash">/</span>
          <span className={p.registered ? "text-lime" : "text-amber"}>{p.registered === null ? "checking registry" : p.registered ? "registered" : "not registered"}</span>
        </div>
        <button onClick={() => p.refresh()} className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 font-mono text-[11px] uppercase tracking-[0.12em] text-smoke hover:text-bone" aria-label="Refresh balances">
          <RefreshCw className={`h-3.5 w-3.5 ${p.syncing ? "animate-spin" : ""}`} /> Sync
        </button>
      </div>
    );
    if (p.error) key = "ready-error";
  } else {
    content = null;
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div key={key} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={{ duration: 0.35, ease: EASE_OUT }}>
        {content}
        {p.status === "ready" && p.error && <p className="mt-2 text-xs text-danger">{p.error}</p>}
        {wallet.status === "connected" && !wallet.chainSupported && (
          <p className="mt-3 text-xs text-amber">Your wallet doesn&apos;t list Solana {NETWORK_LABEL}. Switch its network before signing.</p>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

function Row({
  title,
  body,
  action,
  icon,
  tone = "default",
  error,
}: {
  title: string;
  body: React.ReactNode;
  action?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: "default" | "amber" | "danger";
  error?: string | null;
}) {
  const toneCls = tone === "amber" ? "border-amber/25 bg-amber/[0.04]" : tone === "danger" ? "border-danger/30 bg-danger/[0.05]" : "border-line bg-white/[0.02]";
  const iconCls = tone === "amber" ? "text-amber" : tone === "danger" ? "text-danger" : "text-lime";
  return (
    <div className={`rounded-2xl border p-4 ${toneCls}`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-3">
          {icon && <span className={`mt-0.5 ${iconCls}`}>{icon}</span>}
          <div>
            <div className="text-[15px] font-medium tracking-[-0.01em]">{title}</div>
            <div className="mt-1 text-[13px] leading-relaxed text-fog">{body}</div>
            {error && <div className="mt-2 text-[13px] text-danger" role="alert">{error}</div>}
          </div>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
    </div>
  );
}
