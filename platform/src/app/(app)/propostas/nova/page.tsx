import type { Metadata } from "next";
import { Suspense } from "react";
import { ProposalCreate } from "@/components/proposals/proposal-create";
import { ShellFallback } from "@/components/shell/fallback";

export const metadata: Metadata = {
  title: "Nova proposta",
};

export default function NewProposalPage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <ProposalCreate />
    </Suspense>
  );
}
