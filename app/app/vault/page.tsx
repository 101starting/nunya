import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/PageHeader";
import { QuantumVault } from "@/components/quantum/QuantumVault";

export const metadata: Metadata = { title: "Quantum vault" };

export default function Page() {
  return (
    <>
      <PageHeader index="00 · Quantum vault" title="Keys that outlast" accent="the future." description="Park SOL behind hash-based one-time signatures instead of your wallet's key. Built to outlast quantum computers." />
      <QuantumVault />
    </>
  );
}
