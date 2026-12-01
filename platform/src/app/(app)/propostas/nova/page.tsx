import type { Metadata } from "next";
import { Suspense } from "react";
import { ProposalCreate } from "@/components/proposals/proposal-create";
import { ShellFallback } from "@/components/shell/fallback";

export const metadata: Metadata = {
  title: "Nova proposta",
};

export default function NewProposalPage({
  searchParams,
}: {
  searchParams: Promise<{ concurso?: string }>;
}) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <NewProposalBody searchParams={searchParams} />
    </Suspense>
  );
}

async function NewProposalBody({
  searchParams,
}: {
  searchParams: Promise<{ concurso?: string }>;
}) {
  const params = await searchParams;
  return <ProposalCreate initialTenderId={params.concurso} />;
}
