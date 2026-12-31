import type { Metadata } from "next";
import { Suspense } from "react";
import { ProposalCreate } from "@/components/proposals/proposal-create";
import { ProposalCreateSkeleton } from "@/components/skeletons/page-skeletons";

export const metadata: Metadata = {
  title: "Nova proposta",
};

export default function NewProposalPage() {
  return (
    <Suspense fallback={<ProposalCreateSkeleton />}>
      <ProposalCreate />
    </Suspense>
  );
}
