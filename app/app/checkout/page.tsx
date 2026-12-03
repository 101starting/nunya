import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/PageHeader";
import { CheckoutTool } from "@/components/checkout/CheckoutTool";

export const metadata: Metadata = { title: "Checkout" };

export default function Page() {
  return (
    <>
      <PageHeader
        index="07 · Checkout"
        title="Take payments."
        accent="Keep the receipts."
        description="Create an order, share its link or QR, or paste a button on your site. Customers pay confidentially; the order flips to Paid when it lands."
      />
      <CheckoutTool />
    </>
  );
}
