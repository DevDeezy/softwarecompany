import type { Metadata } from "next"
import { Suspense } from "react"
import { CompanyDetail } from "@/components/companies/company-detail"
import { CompanyDetailSkeleton } from "@/components/skeletons/page-skeletons"

export const metadata: Metadata = {
  title: "Empresa",
}

export default function CompanyDetailPage() {
  return (
    <Suspense fallback={<CompanyDetailSkeleton />}>
      <CompanyDetail />
    </Suspense>
  )
}
