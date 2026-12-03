import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/PageHeader";
import { ReceiveTool } from "@/components/app/WalletTools";

export const metadata: Metadata = { title: "Receive" };

export default function Page() {
  return (
    <>
      <PageHeader index="04 · Receive" title="Get paid," accent="quietly." description="Your address, its QR, and the one-time registration that lets senders reach you confidentially." />
      <ReceiveTool />
    </>
  );
}
