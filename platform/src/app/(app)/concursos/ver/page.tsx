import type { Metadata } from "next";
import { Suspense } from "react";
import { ShellFallback } from "@/components/shell/fallback";
import { TenderByQuery } from "@/components/tenders/tender-by-query";

export const metadata: Metadata = {
  title: "Concurso",
};

export default function TenderByQueryPage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <TenderByQuery />
    </Suspense>
  );
}
