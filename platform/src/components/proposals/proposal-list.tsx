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

export function ProposalList() {
  const { can } = useWorkspace()
  const canEdit = can("propostas")
  const [proposals, setProposals] = useState<{ id: string; title: string; status: "rascunho" | "em-revisao" | "submetida"; updatedAt: string; tenderTitle: string | null }[]>([])
  useEffect(() => {
    if (!isRemoteEnabled()) return
    fetchProposals()
      .then((body) => setProposals(body.data.map((item) => ({
        ...item,
        status: item.status as "rascunho" | "em-revisao" | "submetida",
      }))))
      .catch(() => setProposals([]))
  }, [])

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow="Propostas"
        title="Rascunhos"
        description="Rascunhos gravados nesta conta, a partir de um concurso real."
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
      <div className="grid gap-3">
        {proposals.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ainda não há propostas nesta conta.</p>
        ) : null}
        {proposals.map((proposal) => (
            <Link
              key={proposal.id}
              href={proposalPath(proposal.id)}
              className="rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-colors hover:bg-muted/40"
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{proposal.title}</span>
                <StatusPill tone={toneForProposal(proposal.status)}>
                  {PROPOSAL_STATUS_LABEL[proposal.status]}
                </StatusPill>
              </span>
              <span className="mt-1 block text-sm text-muted-foreground">
                {proposal.tenderTitle || "Concurso"} · {formatDateTime(proposal.updatedAt)}
              </span>
            </Link>
        ))}
      </div>
    </div>
  )
}
