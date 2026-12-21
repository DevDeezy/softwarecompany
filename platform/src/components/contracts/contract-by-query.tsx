"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { DetailView } from "@/components/records/detail-view"
import { readLocation } from "@/components/records/location-map"
import { buildDetail, type DetailSection } from "@/lib/record-details"
import { fetchRemoteContract, isRemoteEnabled, type RemoteContract } from "@/lib/remote-api"

function isSection(value: unknown): value is DetailSection {
  if (!value || typeof value !== "object") return false
  const section = value as DetailSection
  return typeof section.title === "string" && Array.isArray(section.fields)
}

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

  const record = contract as RemoteContract & Record<string, unknown>
  const incoming = record.sections
  const sections = Array.isArray(incoming) && incoming.length > 0 && incoming.every(isSection)
    ? (incoming as DetailSection[])
    : buildDetail(record, "contract").sections
  const title = contract.object || contract.externalId
  const subtitle = [contract.authorityName, contract.winnerNames].filter(Boolean).join(" · ")
  const fields = sections.flatMap((section) => section.fields)
  const badges = ["Procedimento", "Tipo de contrato"]
    .map((label) => fields.find((field) => field.label === label)?.value)
    .filter((item): item is string => Boolean(item))

  return (
    <DetailView
      backHref="/contratos"
      backLabel="Voltar aos contratos"
      kicker={contract.announcementNumber ? `Anúncio ${contract.announcementNumber}` : contract.externalId}
      title={title}
      subtitle={subtitle}
      badges={badges}
      sections={sections}
      location={readLocation(record.location)}
    />
  )
}
