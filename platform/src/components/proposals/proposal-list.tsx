"use client"

import Link from "next/link"
import { PageHeader, StatusPill, UpgradeNote } from "@/components/common"
import { buttonVariants } from "@/components/ui/button"
import { formatDateTime } from "@/lib/format"
import { PROPOSAL_STATUS_LABEL, toneForProposal } from "@/lib/labels"
import { proposalPath } from "@/lib/paths"
import { ApiError, fetchProposals, isRemoteEnabled, patchProposal } from "@/lib/remote-api"
import { useWorkspace } from "@/lib/workspace"
import { cn } from "@/lib/utils"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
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
  const remote = isRemoteEnabled()
  const [proposals, setProposals] = useState<ProposalCard[]>([])
  const [loaded, setLoaded] = useState(!remote)
  const [error, setError] = useState(remote ? "" : "Defina NEXT_PUBLIC_API_URL para ler as propostas desta conta.")
  const [moveError, setMoveError] = useState("")
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [overStage, setOverStage] = useState<ProposalStatus | null>(null)
  const dragged = useRef(false)

  useEffect(() => {
    if (!remote) return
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
  }, [remote])

  async function moveProposal(id: string, status: ProposalStatus) {
    const current = proposals.find((proposal) => proposal.id === id)
    if (!current || current.status === status || !canEdit) return
    const previous = proposals
    setMoveError("")
    setProposals((items) => items.map((proposal) => (proposal.id === id ? { ...proposal, status } : proposal)))
    try {
      await patchProposal(id, { status })
    } catch (caught: unknown) {
      setProposals(previous)
      const message = caught instanceof ApiError ? caught.message : "Não foi possível mudar a fase da proposta."
      setMoveError(message)
      toast.error(message)
    }
  }

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow="Propostas"
        title="Pipeline de propostas"
        description="Cada proposta desta conta aparece na fase em que está: rascunho, em revisão ou submetida. Arraste um cartão para outra coluna para mudar a fase."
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
      {moveError ? <p className="text-sm text-destructive">{moveError}</p> : null}
      {loaded && !error && proposals.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ainda não há propostas nesta conta.</p>
      ) : null}
      {loaded && !error && proposals.length > 0 ? (
        <div className="grid min-w-0 gap-4 lg:grid-cols-3">
          {STAGES.map((stage) => {
            const items = proposals.filter((proposal) => proposal.status === stage)
            return (
              <section
                key={stage}
                className={cn(
                  "flex min-h-40 min-w-0 flex-col gap-3 rounded-xl bg-muted/40 p-3",
                  overStage === stage && draggingId ? "ring-2 ring-copper" : "",
                )}
                onDragOver={(event) => {
                  if (!canEdit || !draggingId) return
                  event.preventDefault()
                  setOverStage(stage)
                }}
                onDragLeave={(event) => {
                  if (event.currentTarget.contains(event.relatedTarget as Node)) return
                  setOverStage((current) => (current === stage ? null : current))
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  const id = event.dataTransfer.getData("text/plain") || draggingId
                  setOverStage(null)
                  setDraggingId(null)
                  if (id) void moveProposal(id, stage)
                }}
              >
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
                      draggable={canEdit}
                      onPointerDown={() => {
                        dragged.current = false
                      }}
                      onDragStart={(event) => {
                        dragged.current = true
                        setDraggingId(proposal.id)
                        event.dataTransfer.setData("text/plain", proposal.id)
                        event.dataTransfer.effectAllowed = "move"
                      }}
                      onDragEnd={() => {
                        setDraggingId(null)
                        setOverStage(null)
                        window.setTimeout(() => {
                          dragged.current = false
                        }, 0)
                      }}
                      onClick={(event) => {
                        if (dragged.current) event.preventDefault()
                      }}
                      className={cn(
                        "min-w-0 rounded-xl bg-card p-3 ring-1 ring-foreground/10 transition-colors hover:bg-muted/40",
                        canEdit ? "cursor-grab active:cursor-grabbing" : "",
                        draggingId === proposal.id ? "opacity-50" : "",
                      )}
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
