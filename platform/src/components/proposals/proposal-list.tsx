"use client"

import Link from "next/link"
import { PageHeader, StatusPill, UpgradeNote } from "@/components/common"
import { buttonVariants } from "@/components/ui/button"
import { daysUntil, formatDateShort, formatDateTime, formatEUR } from "@/lib/format"
import { PROPOSAL_STATUS_LABEL, toneForProposal } from "@/lib/labels"
import { proposalPath } from "@/lib/paths"
import { ApiError, fetchProposals, isRemoteEnabled, patchProposal } from "@/lib/remote-api"
import { useWorkspace } from "@/lib/workspace"
import { cn } from "@/lib/utils"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import type { ProposalStatus } from "@/lib/types"
import { useDelayedFlag } from "@/lib/use-delayed-flag"
import { ProposalListSkeleton } from "@/components/skeletons/page-skeletons"

function ProposalListLoading() {
  const showSkeleton = useDelayedFlag(true)
  return showSkeleton ? <ProposalListSkeleton /> : null
}

const STAGES: ProposalStatus[] = ["rascunho", "em-revisao", "submetida", "ganha", "perdida"]

type ProposalCard = {
  id: string
  title: string
  status: ProposalStatus
  position: number
  updatedAt: string
  tenderTitle: string | null
  tenderDeadline: string | null
  tenderDeadlineTime: string | null
  tenderEstimatedValue: number | null
}

type DropTarget = { stage: ProposalStatus; index: number }

function stageItems(proposals: ProposalCard[], stage: ProposalStatus, excludeId?: string | null) {
  return proposals
    .filter((proposal) => proposal.status === stage && proposal.id !== excludeId)
    .sort((a, b) => a.position - b.position || a.title.localeCompare(b.title, "pt"))
}

function reorderProposals(proposals: ProposalCard[], id: string, stage: ProposalStatus, index: number) {
  const card = proposals.find((proposal) => proposal.id === id)
  if (!card) return proposals
  const rest = proposals.filter((proposal) => proposal.id !== id)
  const destination = stageItems(rest, stage)
  const target = Math.max(0, Math.min(index, destination.length))
  destination.splice(target, 0, { ...card, status: stage })
  return STAGES.flatMap((current) => {
    const items = current === stage ? destination : stageItems(rest, current)
    return items.map((proposal, position) => ({ ...proposal, position }))
  })
}

function DropLine() {
  return <div aria-hidden className="h-1 rounded-full bg-copper" />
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
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null)
  const dragged = useRef(false)
  const dropTargetRef = useRef<DropTarget | null>(null)

  useEffect(() => {
    if (!remote) return
    const controller = new AbortController()
    fetchProposals(controller.signal)
      .then((body) => {
        if (controller.signal.aborted) return
        setProposals(
          body.data.map((item, index) => ({
            id: item.id,
            title: item.title,
            status: STAGES.includes(item.status as ProposalStatus) ? (item.status as ProposalStatus) : "rascunho",
            position: Number.isInteger(item.position) ? item.position : index,
            updatedAt: item.updatedAt,
            tenderTitle: item.tenderTitle,
            tenderDeadline: item.tenderDeadline,
            tenderDeadlineTime: item.tenderDeadlineTime,
            tenderEstimatedValue: item.tenderEstimatedValue == null ? null : Number(item.tenderEstimatedValue),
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

  function markDropTarget(next: DropTarget | null) {
    dropTargetRef.current = next
    setDropTarget(next)
  }

  async function moveProposal(id: string, stage: ProposalStatus, index: number) {
    const current = proposals.find((proposal) => proposal.id === id)
    if (!current || !canEdit) return
    const column = stageItems(proposals, current.status)
    const currentIndex = column.findIndex((proposal) => proposal.id === id)
    if (current.status === stage && currentIndex === index) return
    const previous = proposals
    const next = reorderProposals(proposals, id, stage, index)
    const placed = stageItems(next, stage).findIndex((proposal) => proposal.id === id)
    setMoveError("")
    setProposals(next)
    try {
      await patchProposal(id, { status: stage, position: placed })
    } catch (caught: unknown) {
      setProposals(previous)
      const message = caught instanceof ApiError ? caught.message : "Não foi possível guardar a ordem das propostas."
      setMoveError(message)
      toast.error(message)
    }
  }

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow="Propostas"
        title="Pipeline de propostas"
        description="Cada proposta desta conta aparece na fase em que está. Arraste um cartão para o colocar acima ou abaixo de outro, nesta fase ou noutra."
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
      {!loaded ? <ProposalListLoading /> : null}
      {error ? <p className="text-sm text-muted-foreground">{error}</p> : null}
      {moveError ? <p className="text-sm text-destructive">{moveError}</p> : null}
      {loaded && !error && proposals.length === 0 ? (
        <p className="text-sm text-muted-foreground">Ainda não há propostas nesta conta.</p>
      ) : null}
      {loaded && !error && proposals.length > 0 ? <OutcomeSummary proposals={proposals} /> : null}
      {loaded && !error && proposals.length > 0 ? (
        <div className="flex min-w-0 gap-3 overflow-x-auto pb-2">
          {STAGES.map((stage) => {
            const items = stageItems(proposals, stage)
            const visible = stageItems(proposals, stage, draggingId)
            return (
              <section
                key={stage}
                className={cn(
                  "flex min-h-40 w-64 shrink-0 flex-col gap-3 rounded-xl bg-muted/40 p-3 xl:w-auto xl:min-w-0 xl:flex-1",
                  dropTarget?.stage === stage && draggingId ? "ring-2 ring-copper" : "",
                )}
                onDragOver={(event) => {
                  if (!canEdit || !draggingId) return
                  event.preventDefault()
                  const overCard = (event.target as HTMLElement).closest("[data-proposal-id]")
                  if (!overCard) markDropTarget({ stage, index: visible.length })
                }}
                onDragLeave={(event) => {
                  if (event.currentTarget.contains(event.relatedTarget as Node)) return
                  if (dropTargetRef.current?.stage === stage) markDropTarget(null)
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  const id = event.dataTransfer.getData("text/plain") || draggingId
                  const target = dropTargetRef.current
                  markDropTarget(null)
                  setDraggingId(null)
                  if (!id) return
                  const index = target?.stage === stage ? target.index : visible.length
                  void moveProposal(id, stage, index)
                }}
              >
                <div className="flex items-center justify-between gap-2 px-1">
                  <h2 className="font-medium">{PROPOSAL_STATUS_LABEL[stage]}</h2>
                  <span className="rounded-full bg-card px-2 py-0.5 text-xs text-muted-foreground ring-1 ring-foreground/10">
                    {items.length}
                  </span>
                </div>
                {items.length === 0 ? (
                  <>
                    {dropTarget?.stage === stage && draggingId ? <DropLine /> : null}
                    <p className="px-1 text-sm text-muted-foreground">Nenhuma proposta nesta fase.</p>
                  </>
                ) : (
                  <>
                    {items.map((proposal) => {
                      const visibleIndex = visible.findIndex((item) => item.id === proposal.id)
                      const showBefore =
                        dropTarget?.stage === stage && draggingId && visibleIndex === dropTarget.index
                      return (
                        <div key={proposal.id} className="flex min-w-0 flex-col gap-2">
                          {showBefore ? <DropLine /> : null}
                          <Link
                            href={proposalPath(proposal.id)}
                            data-proposal-id={proposal.id}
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
                            onDragOver={(event) => {
                              if (!canEdit || !draggingId || proposal.id === draggingId) return
                              event.preventDefault()
                              event.stopPropagation()
                              const rect = event.currentTarget.getBoundingClientRect()
                              const before = event.clientY < rect.top + rect.height / 2
                              const hoverIndex = visible.findIndex((item) => item.id === proposal.id)
                              if (hoverIndex < 0) return
                              markDropTarget({ stage, index: before ? hoverIndex : hoverIndex + 1 })
                            }}
                            onDragEnd={() => {
                              setDraggingId(null)
                              markDropTarget(null)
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
                            <DeadlineNote deadline={proposal.tenderDeadline} time={proposal.tenderDeadlineTime} />
                          </Link>
                        </div>
                      )
                    })}
                    {dropTarget?.stage === stage && draggingId && dropTarget.index >= visible.length ? <DropLine /> : null}
                  </>
                )}
              </section>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

function DeadlineNote({ deadline, time }: { deadline: string | null; time: string | null }) {
  if (!deadline) return null
  const days = daysUntil(deadline)
  const label = days < 0 ? "Prazo terminado" : days === 0 ? "Termina hoje" : days <= 7 ? `Termina em ${days} dia${days === 1 ? "" : "s"}` : null
  return (
    <span className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">
        Prazo {formatDateShort(deadline)}
        {time ? ` · ${time}` : ""}
      </span>
      {label ? (
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", days < 0 ? "bg-destructive/10 text-destructive" : "bg-warning/15 text-warning")}>
          {label}
        </span>
      ) : null}
    </span>
  )
}

function OutcomeSummary({ proposals }: { proposals: ProposalCard[] }) {
  const won = proposals.filter((proposal) => proposal.status === "ganha")
  const lost = proposals.filter((proposal) => proposal.status === "perdida")
  const closed = won.length + lost.length
  const valued = won.filter((proposal) => proposal.tenderEstimatedValue != null)
  const total = valued.reduce((sum, proposal) => sum + (proposal.tenderEstimatedValue ?? 0), 0)
  if (closed === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        A taxa de sucesso aparece quando houver propostas marcadas como ganhas ou perdidas.
      </p>
    )
  }
  const rate = Math.round((won.length / closed) * 100)
  return (
    <section className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-xl bg-card p-3 ring-1 ring-foreground/10">
        <p className="text-xs text-muted-foreground">Taxa de sucesso</p>
        <p className="mt-1 font-medium">{rate}% · {won.length} ganha{won.length === 1 ? "" : "s"} em {closed}</p>
      </div>
      <div className="rounded-xl bg-card p-3 ring-1 ring-foreground/10">
        <p className="text-xs text-muted-foreground">Valor base dos concursos ganhos</p>
        <p className="mt-1 font-medium">{valued.length > 0 ? formatEUR(total) : "Sem valor base guardado"}</p>
      </div>
      <div className="rounded-xl bg-card p-3 ring-1 ring-foreground/10">
        <p className="text-xs text-muted-foreground">Propostas fechadas</p>
        <p className="mt-1 font-medium">{won.length} ganhas · {lost.length} perdidas</p>
      </div>
    </section>
  )
}
