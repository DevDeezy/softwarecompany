import type { Metadata } from "next";
import { Suspense } from "react";
import { ProposalByQuery } from "@/components/proposals/proposal-by-query";
import { ProposalEditorSkeleton } from "@/components/skeletons/page-skeletons";

export const metadata: Metadata = {
  title: "Proposta",
};

export default function ProposalByQueryPage() {
  return (
    <Suspense fallback={<ProposalEditorSkeleton />}>
      <ProposalByQuery />
    </Suspense>
  );
}
