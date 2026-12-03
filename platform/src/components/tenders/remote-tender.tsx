"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { TenderDetail } from "@/components/tenders/tender-detail"
import { fetchRemoteTender, isRemoteEnabled } from "@/lib/remote-api"
import type { Tender } from "@/lib/types"

export function RemoteTender({ id }: { id: string }) {
  const [tender, setTender] = useState<Tender | null>(null)
  const [missing, setMissing] = useState(false)

  useEffect(() => {
    if (!isRemoteEnabled()) {
      setMissing(true)
      return
    }
    fetchRemoteTender(id)
      .then(setTender)
      .catch(() => setMissing(true))
  }, [id])

  if (tender) return <TenderDetail tender={tender} />
  if (!missing) {
    return <p className="p-8 text-sm text-muted-foreground">A carregar o concurso…</p>
  }
  return (
    <div className="mx-auto max-w-xl p-8">
      <h1 className="font-heading text-3xl">Concurso não encontrado</h1>
      <Link href="/concursos" className="mt-4 inline-block text-sm underline">
        Voltar aos concursos
      </Link>
    </div>
  )
}
