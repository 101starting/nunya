import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/PageHeader";
import { RequestBuilder } from "@/components/pay/RequestBuilder";

export const metadata: Metadata = { title: "Pay-me links" };

export default function Page() {
  return (
    <>
      <PageHeader
        index="05 · Pay-me links"
        title="Ask for it."
        accent="Privately."
        description="Make a link anyone can pay. If you've registered a private wallet, the amount is encrypted onchain — only you and the payer know it."
      />
      <RequestBuilder />
    </>
  );
}
