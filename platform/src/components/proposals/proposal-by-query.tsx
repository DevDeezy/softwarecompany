"use client"

import { useSearchParams } from "next/navigation"
import { ProposalEditor } from "@/components/proposals/proposal-editor"

export function ProposalByQuery() {
  const id = useSearchParams().get("id") ?? ""
  return <ProposalEditor id={id} />
}
