import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/ui/Logo";
import { WalletButton } from "@/components/wallet/WalletButton";
import { PayFlow } from "@/components/pay/PayFlow";
import { NETWORK, NETWORK_LABEL } from "@/lib/config";

export const metadata: Metadata = {
  title: "Pay — NUNYA",
  description: "Someone sent you a NUNYA payment request. Pay it privately on Solana.",
  robots: { index: false, follow: false },
};

export default function PayPage() {
  return (
    <div className="relative min-h-[100dvh]">
      <div className="pointer-events-none fixed inset-0 -z-10" aria-hidden>
        <div className="absolute inset-0 grid-lines opacity-40 [mask-image:radial-gradient(ellipse_70%_60%_at_30%_10%,black,transparent)]" />
        <div className="absolute left-[-10%] top-[-20%] h-[70vh] w-[70vh] rounded-full bg-[radial-gradient(circle,rgba(198,255,74,.08),transparent_60%)]" />
      </div>
      <header className="sticky top-0 z-40 border-b border-line bg-ink/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-4 sm:px-6">
          <Link href="/" aria-label="NUNYA home" className="rounded-full px-1 py-1">
            <Logo />
          </Link>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-2 rounded-full border border-line px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-fog sm:inline-flex">
              <span className={`h-1.5 w-1.5 animate-pulse-soft rounded-full ${NETWORK === "mainnet" ? "bg-lime" : "bg-amber"}`} aria-hidden />
              {NETWORK_LABEL}
            </span>
            <WalletButton />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-[1200px] px-4 pb-24 pt-10 sm:px-6 lg:pt-16">
        <PayFlow />
        <p className="mt-16 text-center font-mono text-[11px] text-ash">
          Request details stay in the link — they never reach a server. <Link href="/" className="text-smoke underline underline-offset-4 hover:text-fog">nunya</Link>
        </p>
      </main>
    </div>
  );
}
