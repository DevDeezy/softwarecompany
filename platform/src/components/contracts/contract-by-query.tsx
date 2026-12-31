"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { ContractDetail } from "@/components/contracts/contract-detail"
import { fetchRemoteContract, isRemoteEnabled, type RemoteContract } from "@/lib/remote-api"
import { useDelayedFlag } from "@/lib/use-delayed-flag"
import { RecordDetailSkeleton } from "@/components/skeletons/page-skeletons"

export function ContractByQuery() {
  const id = useSearchParams().get("id") ?? ""
  const [contract, setContract] = useState<RemoteContract | null>(null)
  const [error, setError] = useState("")
  const showSkeleton = useDelayedFlag(Boolean(id) && isRemoteEnabled() && !contract && !error)

  useEffect(() => {
    if (!id || !isRemoteEnabled()) return
    let cancelled = false
    fetchRemoteContract(id)
      .then((row) => {
        if (!cancelled) setContract(row)
      })
      .catch((caught: unknown) => {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "Contrato não encontrado.")
      })
    return () => {
      cancelled = true
    }
  }, [id])

  if (!isRemoteEnabled()) {
    return <p className="text-sm text-muted-foreground">Defina NEXT_PUBLIC_API_URL para abrir contratos.</p>
  }
  if (!id) return <p className="text-sm text-muted-foreground">Abra um contrato a partir da lista.</p>
  if (error) return <p className="text-sm text-muted-foreground">{error}</p>
  if (!contract) return showSkeleton ? <RecordDetailSkeleton backLabel="Voltar aos contratos" /> : null

  return <ContractDetail record={contract as RemoteContract & Record<string, unknown>} />
}
