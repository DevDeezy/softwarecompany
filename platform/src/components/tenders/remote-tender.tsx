"use client"

import { useEffect, useState } from "react"
import { BackLink } from "@/components/shell/back-link"
import { TenderDetail } from "@/components/tenders/tender-detail"
import { fetchTenderRecord, isRemoteEnabled } from "@/lib/remote-api"

export function RemoteTender({ id }: { id: string }) {
  const [record, setRecord] = useState<Record<string, unknown> | null>(null)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    if (!isRemoteEnabled()) {
      setMissing(true)
      return
    }
    fetchTenderRecord(id)
      .then(setRecord)
      .catch(() => setMissing(true))
  }, [id])

  if (record) return <TenderDetail record={record} />
  if (!missing) {
    return <p className="p-8 text-sm text-muted-foreground">A carregar o concurso…</p>
  }
  return (
    <div className="mx-auto max-w-xl p-8">
      <h1 className="font-heading text-3xl">Concurso não encontrado</h1>
      <BackLink fallback="/concursos/" className="mt-4 inline-block text-sm underline">
        Voltar aos concursos
      </BackLink>
    </div>
  )
}
