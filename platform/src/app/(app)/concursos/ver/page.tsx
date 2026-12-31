import type { Metadata } from "next";
import { Suspense } from "react";
import { RecordDetailSkeleton } from "@/components/skeletons/page-skeletons";
import { TenderByQuery } from "@/components/tenders/tender-by-query";

export const metadata: Metadata = {
  title: "Concurso",
};

export default function TenderByQueryPage() {
  return (
    <Suspense fallback={<RecordDetailSkeleton />}>
      <TenderByQuery />
    </Suspense>
  );
}
