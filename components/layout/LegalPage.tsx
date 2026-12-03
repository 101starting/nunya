import Link from "next/link";
import { Logo } from "@/components/ui/Logo";

export const LEGAL_UPDATED = "25 November 2026";
export const OPERATOR = "NUNYA";
export const CONTACT_EMAIL = "nunya@business.com";
export const CONTACT = <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;

/** `wide`: a wider column for tool-like pages. `plain`: no legal typography or "last updated" stamp. */
export function LegalPage({ title, kicker, children, wide = false, plain = false }: { title: string; kicker: string; children: React.ReactNode; wide?: boolean; plain?: boolean }) {
  const col = wide ? "max-w-5xl" : "max-w-3xl";
  return (
    <div className="min-h-[100dvh]">
      <header className="sticky top-0 z-40 border-b border-line bg-ink/80 backdrop-blur-xl">
        <div className={`mx-auto flex h-16 ${col} items-center justify-between px-5`}>
          <Link href="/" aria-label="NUNYA home">
            <Logo />
          </Link>
          <nav className="flex gap-5 text-[13px] text-fog">
            <Link href="/verify" className="hover:text-bone">
              Verify
            </Link>
            <Link href="/terms" className="hover:text-bone">
              Terms
            </Link>
            <Link href="/privacy" className="hover:text-bone">
              Privacy
            </Link>
            <Link href="/app" className="hover:text-bone">
              App
            </Link>
          </nav>
        </div>
      </header>
      <main id="main" className={`mx-auto ${col} px-5 pb-28 pt-14`}>
        <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-smoke">
          <span className="text-lime">{kicker}</span>{!plain && <> · Last updated {LEGAL_UPDATED}</>}
        </div>
        <h1 className="mt-4 text-[clamp(2.4rem,6vw,3.6rem)] font-semibold leading-[0.95] tracking-[-0.05em]">{title}</h1>
        <article className={plain ? "mt-10" : "legal mt-10"}>{children}</article>
      </main>
    </div>
  );
}
