"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { fetchRemoteContracts, isRemoteEnabled, type RemoteContract } from "@/lib/remote-api"
import { contractPath } from "@/lib/paths"
import { formatDateShort, formatEUR } from "@/lib/format"

export function RelatedContracts({ announcementNumber }: { announcementNumber: string }) {
  const [rows, setRows] = useState<RemoteContract[]>([])
  const [loaded, setLoaded] = useState(!announcementNumber || !isRemoteEnabled())
  useEffect(() => {
    if (!announcementNumber || !isRemoteEnabled()) {
      setLoaded(true)
      return
    }
    let cancelled = false
    fetchRemoteContracts({ announcement: announcementNumber, limit: 10 })
      .then((page) => {
        if (!cancelled) setRows(page.data)
      })
      .catch(() => {
        if (!cancelled) setRows([])
      })
      .finally(() => {
        if (!cancelled) setLoaded(true)
      })
    return () => {
      cancelled = true
    }
  }, [announcementNumber])
  if (!announcementNumber) return null
  if (!loaded) {
    return (
      <section aria-busy="true" className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <span className="sr-only">A carregar…</span>
        <div className="skeleton-block h-4 w-48" />
        <div className="skeleton-block mt-3 h-10 w-full" />
        <div className="skeleton-block mt-2 h-10 w-full" />
      </section>
    )
  }
  if (rows.length === 0) return null
  return (
    <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
      <h2 className="font-medium">Contratos deste anúncio</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {rows.map((contract) => (
          <li key={contract.id}>
            <Link href={contractPath(contract.id)} className="text-sm underline-offset-4 hover:underline">
              {contract.object || contract.externalId}
            </Link>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              {contract.winnerNames || "Adjudicatário por indicar"}
              {contract.price ? ` · ${formatEUR(Number(contract.price))}` : ""}
              {contract.publicationDate ? ` · ${formatDateShort(String(contract.publicationDate).slice(0, 10))}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
