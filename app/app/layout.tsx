import type { Metadata } from "next";
import { AppShell } from "@/components/shell/AppShell";

export const metadata: Metadata = {
  title: { default: "App — NUNYA", template: "%s — NUNYA" },
  description: "Private balances, pay-me links, payroll and checkout on Solana. Powered by Helius Privacy.",
};

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
