import type { Metadata } from "next";
import { Suspense } from "react";
import { ProposalEditor } from "@/components/proposals/proposal-editor";
import { ShellFallback } from "@/components/shell/fallback";
import { PROPOSALS } from "@/mock/proposals";

export const metadata: Metadata = {
  title: "Proposta",
};

export function generateStaticParams() {
  return PROPOSALS.map((proposal) => ({ id: proposal.id }));
}

export default function ProposalPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <ProposalBody params={params} />
    </Suspense>
  );
}

async function ProposalBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProposalEditor id={id} />;
}
