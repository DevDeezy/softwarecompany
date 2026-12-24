"use client"

import Link from "next/link"
import { PageHeader, StatusPill, UpgradeNote } from "@/components/common"
import { buttonVariants } from "@/components/ui/button"
import { formatDateTime } from "@/lib/format"
import { PROPOSAL_STATUS_LABEL, toneForProposal } from "@/lib/labels"
import { proposalPath } from "@/lib/paths"
import { fetchProposals, isRemoteEnabled } from "@/lib/remote-api"
import { useWorkspace } from "@/lib/workspace"
import { cn } from "@/lib/utils"
import { useEffect, useState } from "react"
import type { ProposalStatus } from "@/lib/types"

const STAGES: ProposalStatus[] = ["rascunho", "em-revisao", "submetida"]

type ProposalCard = {
  id: string
  title: string
  status: ProposalStatus
  updatedAt: string
  tenderTitle: string | null
}

export function ProposalList() {
  const { can } = useWorkspace()
  const canEdit = can("propostas")
  const [proposals, setProposals] = useState<ProposalCard[]>([])
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!isRemoteEnabled()) {
      setLoaded(true)
      setError("Defina NEXT_PUBLIC_API_URL para ler as propostas desta conta.")
      return
    }
    const controller = new AbortController()
    fetchProposals(controller.signal)
      .then((body) => {
        if (controller.signal.aborted) return
        setProposals(
          body.data.map((item) => ({
            id: item.id,
            title: item.title,
            status: STAGES.includes(item.status as ProposalStatus) ? (item.status as ProposalStatus) : "rascunho",
            updatedAt: item.updatedAt,
            tenderTitle: item.tenderTitle,
          })),
        )
        setError("")
        setLoaded(true)
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setProposals([])
        setError("Não foi possível ler as propostas desta conta.")
        setLoaded(true)
      })
    return () => controller.abort()
  }, [])

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow="Propostas"
        title="Pipeline de propostas"
        description="Cada proposta desta conta aparece na fase em que está: rascunho, em revisão ou submetida."
        actions={
          canEdit ? (
            <Link href="/propostas/nova" className={cn(buttonVariants(), "h-10")}>
              Nova proposta
            </Link>
          ) : null
        }
      />
      {!canEdit ? (
        <UpgradeNote minPlan="plus">
          Gerar e editar propostas é do plano Plus, para gestor ou administrador.
          Os rascunhos já existentes podem ser lidos.
        </UpgradeNote>
      ) : null}
      {!loaded ? <p className="text-sm text-muted-foreground">A carregar as propostas…</p> : null}
      {error ? <p className="text-sm text-muted-foreground">{error}</p> : null}
      {loaded && !error && proposals.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ainda não há propostas nesta conta.</p>
      ) : null}
      {loaded && !error && proposals.length > 0 ? (
        <div className="grid min-w-0 gap-4 lg:grid-cols-3">
          {STAGES.map((stage) => {
            const items = proposals.filter((proposal) => proposal.status === stage)
            return (
              <section key={stage} className="flex min-w-0 flex-col gap-3 rounded-xl bg-muted/40 p-3">
                <div className="flex items-center justify-between gap-2 px-1">
                  <h2 className="font-medium">{PROPOSAL_STATUS_LABEL[stage]}</h2>
                  <span className="rounded-full bg-card px-2 py-0.5 text-xs text-muted-foreground ring-1 ring-foreground/10">
                    {items.length}
                  </span>
                </div>
                {items.length === 0 ? (
                  <p className="px-1 text-sm text-muted-foreground">Nenhuma proposta nesta fase.</p>
                ) : (
                  items.map((proposal) => (
                    <Link
                      key={proposal.id}
                      href={proposalPath(proposal.id)}
                      className="min-w-0 rounded-xl bg-card p-3 ring-1 ring-foreground/10 transition-colors hover:bg-muted/40"
                    >
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium break-words [overflow-wrap:anywhere]">{proposal.title}</span>
                        <StatusPill tone={toneForProposal(proposal.status)}>
                          {PROPOSAL_STATUS_LABEL[proposal.status]}
                        </StatusPill>
                      </span>
                      <span className="mt-1 block text-sm text-muted-foreground break-words [overflow-wrap:anywhere]">
                        {proposal.tenderTitle || "Concurso"} · {formatDateTime(proposal.updatedAt)}
                      </span>
                    </Link>
                  ))
                )}
              </section>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
