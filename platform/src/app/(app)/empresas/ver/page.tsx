import type { Metadata } from "next"
import { Suspense } from "react"
import { CompanyDetail } from "@/components/companies/company-detail"
import { ShellFallback } from "@/components/shell/fallback"

export const metadata: Metadata = {
  title: "Empresa",
}

export default function CompanyDetailPage() {
  return (
    <Suspense fallback={<ShellFallback />}>
      <CompanyDetail />
    </Suspense>
  )
}
