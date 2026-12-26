"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { ContractDetail } from "@/components/contracts/contract-detail"
import { fetchRemoteContract, isRemoteEnabled, type RemoteContract } from "@/lib/remote-api"

export function ContractByQuery() {
  const id = useSearchParams().get("id") ?? ""
  const [contract, setContract] = useState<RemoteContract | null>(null)
  const [error, setError] = useState("")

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
  if (!contract) return <p className="text-sm text-muted-foreground">A carregar…</p>

  return <ContractDetail record={contract as RemoteContract & Record<string, unknown>} />
}
