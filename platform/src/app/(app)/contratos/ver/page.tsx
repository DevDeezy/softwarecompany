import type { Metadata } from "next";
import { Suspense } from "react";
import { ContractByQuery } from "@/components/contracts/contract-by-query";
import { ShellFallback } from "@/components/shell/fallback";

export const metadata: Metadata = {
  title: "Contrato",
};

export default function ContractByQueryPage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <ContractByQuery />
    </Suspense>
  );
}
