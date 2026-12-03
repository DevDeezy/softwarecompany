"use client"

import { useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { PageHeader, StatusPill, UpgradeNote } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PROPOSAL_SECTIONS } from "@/lib/draft"
import { formatEUR } from "@/lib/format"
import { proposalPath } from "@/lib/paths"
import { tenderStatus } from "@/lib/queries"
import { fetchRemoteTender, fetchRemoteTenders, isRemoteEnabled } from "@/lib/remote-api"
import { useWorkspace } from "@/lib/workspace"
import type { Tender } from "@/lib/types"
import { TENDER_STATUS_LABEL, toneForTender } from "@/lib/labels"

export function ProposalCreate() {
  const router = useRouter()
  const initialTenderId = useSearchParams().get("concurso") ?? ""
  const { can, createProposal, proposals } = useWorkspace()
  const [q, setQ] = useState("")
  const [debounced, setDebounced] = useState("")
  const [rows, setRows] = useState<Tender[]>([])
  const [tenderId, setTenderId] = useState(initialTenderId)
  const [picked, setPicked] = useState<Tender | null>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(q.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [q])

  useEffect(() => {
    if (!isRemoteEnabled()) return
    let cancelled = false
    fetchRemoteTenders({ q: debounced || undefined, status: "open", limit: 25, sort: "deadline-asc" })
      .then((page) => {
        if (!cancelled) setRows(page.data)
      })
      .catch(() => {
        if (!cancelled) setRows([])
      })
    return () => {
      cancelled = true
    }
  }, [debounced])

  useEffect(() => {
    if (!initialTenderId || !isRemoteEnabled()) return
    let cancelled = false
    fetchRemoteTender(initialTenderId)
      .then((tender) => {
        if (cancelled) return
        setPicked(tender)
        setTenderId(tender.id)
      })
      .catch(() => {
        if (!cancelled) setPicked(null)
      })
    return () => {
      cancelled = true
    }
  }, [initialTenderId])

  const tender = rows.find((item) => item.id === tenderId) ?? (picked?.id === tenderId ? picked : null)
  const existing = proposals.filter((item) => item.tenderId === tenderId)

  if (!isRemoteEnabled()) {
    return (
      <div className="mx-auto max-w-xl">
        <PageHeader eyebrow="Propostas" title="Nova proposta" description="A geração de rascunhos precisa da API." />
        <p className="text-sm text-muted-foreground">Defina NEXT_PUBLIC_API_URL para escolher um anúncio real.</p>
      </div>
    )
  }

  if (!can("propostas")) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <PageHeader eyebrow="Propostas" title="Nova proposta" description="O gerador monta um rascunho a partir do anúncio." />
        <UpgradeNote minPlan="plus">
          Disponível para gestor ou administrador a partir do plano Plus (70 € / mês, s/ IVA).
        </UpgradeNote>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        eyebrow="Propostas"
        title="Gerar a partir de um concurso"
        description="Pesquise um anúncio aberto na base importada de dados.gov.pt."
      />
      <Input
        value={q}
        onChange={(event) => setQ(event.target.value)}
        placeholder="Objeto, entidade ou anúncio"
        aria-label="Pesquisar concurso para a proposta"
      />
      <div className="flex flex-col gap-2">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum concurso em aberto com esta pesquisa.</p>
        ) : null}
        {rows.map((item) => {
          const active = item.id === tenderId
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTenderId(item.id)
                setPicked(item)
              }}
              className={`rounded-xl bg-card px-4 py-3 text-left ring-1 ${active ? "ring-copper" : "ring-foreground/10"}`}
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{item.title}</span>
                <StatusPill tone={toneForTender(tenderStatus(item))}>{TENDER_STATUS_LABEL[tenderStatus(item)]}</StatusPill>
              </span>
              <span className="mt-1 block text-sm text-muted-foreground">
                {item.entity} · {item.estimatedValue ? formatEUR(item.estimatedValue) : "sem preço"} ·{" "}
                {item.deadline || "sem prazo"}
              </span>
            </button>
          )
        })}
      </div>
      {tender ? (
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">Secções que vão ser criadas</h2>
          <ul className="mt-2 list-disc pl-5 text-sm text-muted-foreground">
            {PROPOSAL_SECTIONS.map((section) => (
              <li key={section.id}>{section.title}</li>
            ))}
          </ul>
          {existing.length > 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Já existe um rascunho para este concurso. Pode gerar outro.</p>
          ) : null}
          <Button
            className="mt-4 h-10"
            onClick={() => {
              const id = createProposal(tender)
              if (!id) {
                toast.error("Não foi possível gerar o rascunho.")
                return
              }
              toast.success("Rascunho criado. Pode editá-lo a seguir.")
              router.push(proposalPath(id))
            }}
          >
            Gerar rascunho
          </Button>
        </section>
      ) : null}
    </div>
  )
}
