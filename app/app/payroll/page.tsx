import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/PageHeader";
import { PayrollTool } from "@/components/payroll/PayrollTool";

export const metadata: Metadata = { title: "Payroll" };

export default function Page() {
  return (
    <>
      <PageHeader
        index="06 · Payroll"
        title="Pay the team."
        accent="Not the timeline."
        description="Paste a list, send once. Each confidential batch pays up to 15 people in a single transaction — nobody sees anyone else's number."
      />
      <PayrollTool />
    </>
  );
}
