import type { Metadata } from "next";
import { Suspense } from "react";
import { ShellFallback } from "@/components/shell/fallback";
import { RemoteTender } from "@/components/tenders/remote-tender";
import { TenderDetail } from "@/components/tenders/tender-detail";
import { getTender, tenders } from "@/mock/tenders";

export function generateStaticParams() {
  return tenders.map((tender) => ({ id: tender.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const tender = getTender(id);
  return { title: tender?.title ?? "Concurso" };
}

export default function TenderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <TenderBody params={params} />
    </Suspense>
  );
}

async function TenderBody({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tender = getTender(id);
  if (!tender) return <RemoteTender id={id} />;
  return <TenderDetail tender={tender} />;
}
