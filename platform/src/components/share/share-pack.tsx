"use client"

import { useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { StatusPill } from "@/components/common"
import { formatDate } from "@/lib/format"
import { DOC_TONE_LABEL, toneForDoc } from "@/lib/labels"
import { documentTone } from "@/lib/queries"
import { fetchPublicShare } from "@/lib/remote-api"
import { useDelayedFlag } from "@/lib/use-delayed-flag"
import { SharePackSkeleton } from "@/components/skeletons/page-skeletons"

export function SharePack() {
  const token = useSearchParams().get("token") ?? ""
  const [company, setCompany] = useState<{ name: string; nipc: string; address: string | null; alvaraNumber: string | null } | null>(null)
  const [documents, setDocuments] = useState<{ name: string; issuer: string | null; expiresAt: string | null; indefinite: boolean }[]>([])
  const [error, setError] = useState("")
  const showSkeleton = useDelayedFlag(!company && !error)

  useEffect(() => {
    if (!token) {
      setError("Esta ligação não tem identificador.")
      return
    }
    fetchPublicShare(token)
      .then((body) => {
        setCompany(body.company)
        setDocuments(body.documents)
      })
      .catch(() => setError("Esta ligação não existe ou já não está disponível."))
  }, [token])

  if (error) {
    return (
      <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-4 px-6 py-16">
        <h1 className="font-heading text-3xl">Dossiê indisponível</h1>
        <p className="text-sm text-muted-foreground">{error}</p>
      </main>
    )
  }
  if (!company) {
    return showSkeleton ? <SharePackSkeleton /> : null
  }
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-6 py-16">
      <div>
        <p className="text-xs font-medium tracking-[0.16em] text-copper uppercase">Dossiê de habilitação</p>
        <h1 className="font-heading mt-2 text-4xl tracking-tight">{company.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          NIPC {company.nipc}
          {company.alvaraNumber ? ` · alvará n.º ${company.alvaraNumber}` : ""}
          {company.address ? ` · ${company.address}` : ""}. Só entram documentos ainda válidos.
        </p>
      </div>
      {documents.length === 0 ? (
        <p className="text-sm text-muted-foreground">Esta conta ainda não tem documentos válidos para partilhar.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {documents.map((document) => {
            const tone = documentTone({ expiresAt: document.expiresAt, indefinite: document.indefinite })
            return (
              <article key={document.name} className="flex items-center justify-between gap-3 rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
                <span>
                  <span className="block text-sm font-medium">{document.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {document.issuer || "Sem emissor"}
                    {document.expiresAt ? ` · ${formatDate(document.expiresAt)}` : ""}
                  </span>
                </span>
                <StatusPill tone={toneForDoc(tone)}>{DOC_TONE_LABEL[tone]}</StatusPill>
              </article>
            )
          })}
        </div>
      )}
    </main>
  )
}
