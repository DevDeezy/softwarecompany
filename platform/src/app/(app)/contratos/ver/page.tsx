import type { Metadata } from "next";
import { Suspense } from "react";
import { ContractByQuery } from "@/components/contracts/contract-by-query";
import { RecordDetailSkeleton } from "@/components/skeletons/page-skeletons";

export const metadata: Metadata = {
  title: "Contrato",
};

export default function ContractByQueryPage() {
  return (
    <Suspense fallback={<RecordDetailSkeleton />}>
      <ContractByQuery />
    </Suspense>
  );
}
