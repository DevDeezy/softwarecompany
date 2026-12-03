import type { Metadata } from "next";
import { Suspense } from "react";
import { ProposalByQuery } from "@/components/proposals/proposal-by-query";
import { ShellFallback } from "@/components/shell/fallback";

export const metadata: Metadata = {
  title: "Proposta",
};

export default function ProposalByQueryPage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <ProposalByQuery />
    </Suspense>
  );
}
