import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SharePack } from "@/components/share/share-pack";
import { ShellFallback } from "@/components/shell/fallback";
import { SHARE_TOKEN } from "@/mock/documents";

export const metadata: Metadata = {
  title: "Dossiê de habilitação",
};

export function generateStaticParams() {
  return [{ token: SHARE_TOKEN }];
}

export default function SharePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <ShareBody params={params} />
    </Suspense>
  );
}

async function ShareBody({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (token !== SHARE_TOKEN) notFound();
  return <SharePack />;
}
