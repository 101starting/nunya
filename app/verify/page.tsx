import type { Metadata } from "next";
import { LegalPage } from "@/components/layout/LegalPage";
import { VerifyPanel } from "@/components/verify/VerifyPanel";

export const metadata: Metadata = {
  title: "Verify it yourself — NUNYA",
  description: "Re-run NUNYA's quantum-vault signing proof in your browser, read the live program from the chain, and follow the real transactions.",
};

export default function Page() {
  return (
    <LegalPage title="Verify it yourself." kicker="Proof" wide plain>
      <p className="mb-12 max-w-2xl text-[17px] leading-relaxed text-fog">
        Don&apos;t take our word for it. Everything below runs in your browser or reads straight from Solana, and all of the code is open.
      </p>
      <VerifyPanel />
    </LegalPage>
  );
}
