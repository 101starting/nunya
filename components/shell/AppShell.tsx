"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { ArrowDownToLine, ArrowLeft, ArrowUpRight, LayoutGrid, Link2, QrCode, Store, Users, Vault, RefreshCw, KeyRound, Atom } from "lucide-react";
import { Logo } from "@/components/ui/Logo";
import { WalletButton } from "@/components/wallet/WalletButton";
import { SoundToggle } from "@/components/audio/Ambient";
import { usePrivacy } from "@/components/providers/PrivacyProvider";
import { useWallet } from "@/components/providers/WalletProvider";
import { NETWORK, NETWORK_LABEL } from "@/lib/config";
import { useEffect, useState } from "react";

type NavItem = { href: string; label: string; icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>; hint: string };

const GROUPS: { label: string; items: NavItem[] }[] = [
  {
    label: "Quantum",
    items: [{ href: "/app/vault", label: "Quantum vault", icon: Atom, hint: "hash-signed SOL" }],
  },
  {
    label: "Wallet",
    items: [
      { href: "/app", label: "Overview", icon: LayoutGrid, hint: "balances · history" },
      { href: "/app/send", label: "Send", icon: ArrowUpRight, hint: "private → anyone" },
      { href: "/app/fund", label: "Fund", icon: ArrowDownToLine, hint: "public → private" },
      { href: "/app/receive", label: "Receive", icon: QrCode, hint: "address · registry" },
    ],
  },
  {
    label: "Tools",
    items: [
      { href: "/app/request", label: "Pay-me links", icon: Link2, hint: "request a payment" },
      { href: "/app/payroll", label: "Payroll", icon: Users, hint: "batch send" },
      { href: "/app/checkout", label: "Checkout", icon: Store, hint: "merchant links" },
    ],
  },
];

const ALL: NavItem[] = GROUPS.flatMap((g) => g.items);

function isActive(pathname: string, href: string) {
  return href === "/app" ? pathname === "/app" : pathname === href || pathname.startsWith(href + "/");
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="relative min-h-[100dvh]">
      <div className="pointer-events-none fixed inset-0 -z-10" aria-hidden>
        <div className="absolute inset-0 grid-lines opacity-40 [mask-image:radial-gradient(ellipse_80%_60%_at_60%_0%,black,transparent)]" />
        <div className="absolute right-[-15%] top-[-25%] h-[70vh] w-[70vh] rounded-full bg-[radial-gradient(circle,rgba(198,255,74,.07),transparent_60%)]" />
      </div>

      {/* Top bar */}
      <header className="sticky top-0 z-40 border-b border-line bg-ink/75 backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="rounded-full px-1 py-1" aria-label="NUNYA home">
              <Logo />
            </Link>
            <span className="hidden h-5 w-px bg-line-strong sm:block" aria-hidden />
            <span className="hidden font-mono text-[11px] uppercase tracking-[0.18em] text-smoke sm:block">App</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-2 rounded-full border border-line px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-fog sm:inline-flex" title={`Solana ${NETWORK_LABEL}`}>
              <span className={`h-1.5 w-1.5 animate-pulse-soft rounded-full ${NETWORK === "mainnet" ? "bg-lime" : "bg-amber"}`} aria-hidden />
              {NETWORK_LABEL}
            </span>
            <SoundToggle />
            <WalletButton />
          </div>
        </div>
        {/* Mobile tool strip */}
        <nav aria-label="App sections" className="border-t border-line lg:hidden">
          <ul className="flex gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none]">
            {ALL.map((it) => {
              const active = isActive(pathname, it.href);
              return (
                <li key={it.href} className="shrink-0">
                  <Link
                    href={it.href}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] transition-colors ${active ? "text-bone" : "text-fog"}`}
                  >
                    {active && <motion.span layoutId="m-nav" className="absolute inset-0 rounded-full border border-line-strong bg-white/[0.06]" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
                    <it.icon className="relative h-3.5 w-3.5" aria-hidden />
                    <span className="relative">{it.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>

      <div className="mx-auto grid max-w-[1440px] lg:grid-cols-[248px_minmax(0,1fr)]">
        {/* Rail */}
        <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] flex-col justify-between border-r border-line px-3 py-6 lg:flex" aria-label="App navigation">
          <nav className="space-y-7">
            {GROUPS.map((g) => (
              <div key={g.label}>
                <div className="px-3 font-mono text-[10.5px] uppercase tracking-[0.2em] text-ash">{g.label}</div>
                <ul className="mt-2 space-y-0.5">
                  {g.items.map((it) => {
                    const active = isActive(pathname, it.href);
                    return (
                      <li key={it.href}>
                        <Link
                          href={it.href}
                          aria-current={active ? "page" : undefined}
                          className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors ${active ? "text-bone" : "text-fog hover:bg-white/[0.03] hover:text-bone"}`}
                        >
                          {active && (
                            <motion.span layoutId="rail-active" className="absolute inset-0 rounded-xl border border-line-strong bg-white/[0.05]" transition={{ type: "spring", stiffness: 420, damping: 36 }}>
                              <span className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-lime" />
                            </motion.span>
                          )}
                          <it.icon className={`relative h-4 w-4 shrink-0 ${active ? "text-lime" : "text-smoke group-hover:text-fog"}`} aria-hidden />
                          <span className="relative min-w-0">
                            <span className="block text-sm font-medium leading-tight">{it.label}</span>
                            <span className="block truncate font-mono text-[10.5px] text-smoke">{it.hint}</span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </nav>
          <div className="space-y-3">
            <RailStatus />
            <Link href="/" className="flex items-center gap-2 px-3 font-mono text-[11px] uppercase tracking-[0.14em] text-smoke hover:text-bone">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to site
            </Link>
          </div>
        </aside>

        <main id="main" className="min-w-0 px-4 pb-24 pt-8 sm:px-8 lg:px-12 lg:pt-12">
          {children}
        </main>
      </div>
    </div>
  );
}

function RailStatus() {
  const w = useWallet();
  const p = usePrivacy();
  const [, force] = useState(0);
  useEffect(() => {
    const id = setInterval(() => force((x) => x + 1), 15_000);
    return () => clearInterval(id);
  }, []);

  const ago = p.lastSyncedAt ? Math.max(0, Math.round((Date.now() - p.lastSyncedAt) / 1000)) : null;
  const label =
    w.status !== "connected"
      ? "No wallet"
      : p.status === "ready"
        ? "Unlocked"
        : p.status === "unconfigured"
          ? "Unavailable"
          : p.status === "loading"
            ? "Loading SDK"
            : p.status === "error"
              ? "SDK unavailable"
              : "Locked";

  return (
    <div className="rounded-2xl border border-line bg-ink-2 p-3.5">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.16em] text-fog">
          <Vault className={`h-3.5 w-3.5 ${p.status === "ready" ? "text-lime" : "text-smoke"}`} aria-hidden />
          {label}
        </span>
        {p.status === "ready" && (
          <button onClick={() => p.refresh()} className="rounded-full p-1 text-smoke hover:text-bone" aria-label="Sync private balance">
            <RefreshCw className={`h-3.5 w-3.5 ${p.syncing ? "animate-spin" : ""}`} />
          </button>
        )}
      </div>
      <p className="mt-1.5 text-[12px] leading-snug text-smoke">
        {w.status !== "connected"
          ? "Connect to use the tools."
          : p.status === "ready"
            ? ago === null
              ? "Syncing…"
              : ago < 10
                ? "Synced just now."
                : `Synced ${ago < 60 ? `${ago}s` : `${Math.round(ago / 60)}m`} ago.`
            : p.status === "unconfigured"
              ? "Try again shortly."
              : "Keys live in this tab only."}
      </p>
      {w.status !== "connected" ? (
        <button onClick={w.openModal} className="mt-3 w-full rounded-full bg-lime py-2 text-[13px] font-medium text-ink hover:bg-[#d4ff6e]">
          Connect wallet
        </button>
      ) : (p.status === "locked" || p.status === "unlocking") ? (
        <button onClick={() => p.unlock().catch(() => {})} disabled={p.status === "unlocking"} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-full border border-lime/40 py-2 text-[13px] text-lime hover:bg-lime/[0.06] disabled:opacity-50">
          <KeyRound className="h-3.5 w-3.5" /> {p.status === "unlocking" ? "Check wallet…" : "Unlock"}
        </button>
      ) : null}
    </div>
  );
}
