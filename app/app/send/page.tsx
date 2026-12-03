import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/PageHeader";
import { SendTool } from "@/components/app/WalletTools";

export const metadata: Metadata = { title: "Send" };

export default function Page() {
  return (
    <>
      <PageHeader index="02 · Send" title="Send it." accent="Quietly." description="From your private balance to anyone. Confidential to registered private wallets, or a clearly-labeled public withdrawal to everyone else." />
      <SendTool />
    </>
  );
}
