import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/PageHeader";
import { FundTool } from "@/components/app/WalletTools";

export const metadata: Metadata = { title: "Fund" };

export default function Page() {
  return (
    <>
      <PageHeader index="03 · Fund" title="Fund the" accent="vault." description="Move SOL or USDC from your public wallet into your private balance. The deposit is public; everything after it isn't." />
      <FundTool />
    </>
  );
}
