"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { formatDateShort, formatEUR } from "@/lib/format"
import { baseContractUrl } from "@/lib/paths"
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
  return (
    <article className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <Link href="/contratos" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
        Voltar aos contratos
      </Link>
      <h1 className="font-heading text-3xl tracking-tight">{contract.object || contract.externalId}</h1>
      <dl className="grid gap-3 sm:grid-cols-2">
        <Item label="Adjudicante" value={contract.authorityName || "—"} />
        <Item label="NIF adjudicante" value={contract.authorityNif || "—"} />
        <Item label="Adjudicatário" value={contract.winnerNames || "—"} />
        <Item label="Procedimento" value={contract.procedureType || "—"} />
        <Item label="Preço contratual" value={contract.price ? formatEUR(Number(contract.price)) : "—"} />
        <Item label="Preço base" value={contract.basePrice ? formatEUR(Number(contract.basePrice)) : "—"} />
        <Item label="Publicação" value={contract.publicationDate ? formatDateShort(String(contract.publicationDate).slice(0, 10)) : "—"} />
        <Item label="Celebração" value={contract.signingDate ? formatDateShort(String(contract.signingDate).slice(0, 10)) : "—"} />
        <Item label="Prazo de execução" value={contract.executionDays ? `${contract.executionDays} dias` : "—"} />
        <Item label="Local" value={contract.executionPlace || "—"} />
        <Item label="Anúncio" value={contract.announcementNumber || "—"} />
        <Item label="CPV" value={(contract.cpvCodes ?? []).join(", ") || "—"} />
      </dl>
      <a
        href={contract.baseUrl || baseContractUrl(contract.externalId)}
        target="_blank"
        rel="noopener noreferrer"
        className="text-sm underline-offset-4 hover:underline"
      >
        Ver no BASE
      </a>
    </article>
  )
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm">{value}</dd>
    </div>
  )
}
