import type { Metadata } from "next"
import { CompanySearch } from "@/components/companies/company-search"

export const metadata: Metadata = {
  title: "Empresas",
}

export default function CompaniesPage() {
  return <CompanySearch />
}
