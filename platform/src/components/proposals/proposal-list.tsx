"use client"

import Link from "next/link"
import { PageHeader, StatusPill, UpgradeNote } from "@/components/common"
import { buttonVariants } from "@/components/ui/button"
import { formatDateTime } from "@/lib/format"
import { PROPOSAL_STATUS_LABEL, toneForProposal } from "@/lib/labels"
import { getTender } from "@/lib/queries"
import { useWorkspace } from "@/lib/workspace"
import { cn } from "@/lib/utils"

export function ProposalList() {
  const { proposals, can } = useWorkspace()
  const canEdit = can("propostas")

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow="Propostas"
        title="Rascunhos"
        description="Gerados a partir de um concurso e editados à mão. Exportar para PDF ou Word fica simulado."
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
        {proposals.map((proposal) => {
          const tender = getTender(proposal.tenderId)
          const latest = proposal.versions[proposal.versions.length - 1]
          return (
            <Link
              key={proposal.id}
              href={`/propostas/${proposal.id}`}
              className="rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition-colors hover:bg-muted/40"
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{proposal.title}</span>
                <StatusPill tone={toneForProposal(proposal.status)}>
                  {PROPOSAL_STATUS_LABEL[proposal.status]}
                </StatusPill>
              </span>
              <span className="mt-1 block text-sm text-muted-foreground">
                {tender ? tender.entity : "Concurso"} · versão {latest.number} ·{" "}
                {formatDateTime(proposal.updatedAt)}
              </span>
              <span className="mt-2 block text-sm text-muted-foreground">
                {latest.note}
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
