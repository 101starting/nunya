import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/PageHeader";
import { Overview } from "@/components/dashboard/Overview";

export const metadata: Metadata = { title: { absolute: "Overview — NUNYA" } };

export default function Page() {
  return (
    <>
      <PageHeader
        index="01 · Overview"
        title="Your business."
        accent="Nobody else's."
        description="Private balances, decrypted history, and exactly what the chain can see about each transaction."
      />
      <Overview />
    </>
  );
}
