"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { StatusPill, UpgradeNote } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { PROPOSAL_SECTIONS } from "@/lib/draft"
import { formatDateTime } from "@/lib/format"
import { PROPOSAL_STATUS_LABEL, toneForProposal } from "@/lib/labels"
import { tenderPath } from "@/lib/paths"
import { coverageFor } from "@/lib/queries"
import { fetchRemoteTender } from "@/lib/remote-api"
import type { Tender } from "@/lib/types"
import { useWorkspace } from "@/lib/workspace"
import { cn } from "@/lib/utils"
import type { SectionId } from "@/lib/types"

export function ProposalEditor({ id }: { id: string }) {
  const {
    proposals,
    can,
    saveProposalVersion,
    restoreProposalVersion,
    setProposalStatus,
  } = useWorkspace()
  const proposal = proposals.find((item) => item.id === id)
  const latest = proposal?.versions[proposal.versions.length - 1]
  const [viewingId, setViewingId] = useState<string | null>(null)
  const [note, setNote] = useState("")
  const [active, setActive] = useState<SectionId>("identificacao")
  const [buffer, setBuffer] = useState<Record<SectionId, string> | null>(null)
  const [bufferFor, setBufferFor] = useState<string | null>(null)
  const [tender, setTender] = useState<Tender | null>(null)

  useEffect(() => {
    if (!proposal) return
    let cancelled = false
    fetchRemoteTender(proposal.tenderId)
      .then((row) => {
        if (!cancelled) setTender(row)
      })
      .catch(() => {
        if (!cancelled) setTender(null)
      })
    return () => {
      cancelled = true
    }
  }, [proposal])

  if (!proposal || !latest) {
    return (
      <div className="mx-auto max-w-xl">
        <h1 className="font-heading text-3xl">Proposta não encontrada</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Este rascunho não está na demonstração deste browser.
        </p>
        <Link href="/propostas" className="mt-4 inline-block text-sm underline">
          Voltar às propostas
        </Link>
      </div>
    )
  }

  if (bufferFor !== latest.id) {
    setBufferFor(latest.id)
    setBuffer(latest.sections)
    setViewingId(latest.id)
  }

  const viewing =
    proposal.versions.find((version) => version.id === (viewingId ?? latest.id)) ??
    latest
  const isLatest = viewing.id === latest.id
  const canEdit = can("propostas") && proposal.status !== "submetida" && isLatest
  const sections = isLatest && buffer ? buffer : viewing.sections
  const cover = tender && tender.subcategoryId ? safeCover(tender) : null
  const activeSection = PROPOSAL_SECTIONS.find((section) => section.id === active)

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <div>
        <Link
          href="/propostas"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Voltar às propostas
        </Link>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-3xl tracking-tight">{proposal.title}</h1>
          <StatusPill tone={toneForProposal(proposal.status)}>
            {PROPOSAL_STATUS_LABEL[proposal.status]}
          </StatusPill>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          {tender ? (
            <Link href={tenderPath(tender.id)} className="underline-offset-4 hover:underline">
              {tender.reference} · {tender.entity}
            </Link>
          ) : (
            "Concurso removido da base"
          )}
          {" · "}versão {viewing.number} de {proposal.versions.length}
          {" · "}
          {viewing.author}, {formatDateTime(viewing.createdAt)}
        </p>
      </div>

      {!can("propostas") ? (
        <UpgradeNote minPlan="plus">
          Pode ler o rascunho. Editar, guardar versões e exportar exige o plano
          Plus e um perfil de gestor ou administrador.
        </UpgradeNote>
      ) : null}
      {proposal.status === "submetida" ? (
        <p className="rounded-xl bg-muted px-4 py-3 text-sm">
          Proposta marcada como submetida. O texto fica só de leitura até ser
          reaberta.
        </p>
      ) : null}
      {cover && !cover.ok ? (
        <p className="rounded-xl bg-warning/12 px-4 py-3 text-sm text-warning">
          {cover.reason}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)_18rem]">
        <div className="flex flex-col gap-1">
          {PROPOSAL_SECTIONS.map((section) => (
            <button
              key={section.id}
              type="button"
              onClick={() => setActive(section.id)}
              className={cn(
                "rounded-lg px-3 py-2 text-left text-sm",
                active === section.id ? "bg-primary text-primary-foreground" : "hover:bg-muted",
              )}
            >
              {section.title}
            </button>
          ))}
        </div>

        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-heading text-xl">{activeSection?.title}</h2>
          <Textarea
            value={sections[active]}
            readOnly={!canEdit}
            onChange={(event) => {
              const value = event.target.value
              setBuffer((current) =>
                current ? { ...current, [active]: value } : current,
              )
            }}
            className="mt-3 min-h-80 font-sans text-sm leading-6"
          />
          {canEdit ? (
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <Input
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Nota desta versão (opcional)"
              />
              <Button
                className="shrink-0"
                onClick={() => {
                  if (!buffer) return
                  saveProposalVersion(proposal.id, buffer, note)
                  setNote("")
                  toast.success("Nova versão guardada na demonstração.")
                }}
              >
                Guardar versão
              </Button>
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={!can("exportacao") || proposal.status === "submetida" && !can("exportacao")}
              onClick={() => {
                if (!can("exportacao")) {
                  toast.error("A exportação começa no plano Plus.")
                  return
                }
                toast.info("Exportação simulada. A Fase 1 não gera PDF.")
              }}
            >
              Exportar PDF
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                if (!can("exportacao")) {
                  toast.error("A exportação começa no plano Plus.")
                  return
                }
                toast.info("Exportação simulada. A Fase 1 não gera Word.")
              }}
            >
              Exportar Word
            </Button>
            {can("propostas") && proposal.status !== "submetida" ? (
              <Button
                variant="ghost"
                onClick={() => {
                  setProposalStatus(proposal.id, "submetida")
                  toast.success("Marcada como submetida. Continua a ser uma simulação.")
                }}
              >
                Marcar como submetida
              </Button>
            ) : null}
            {can("propostas") && proposal.status === "submetida" ? (
              <Button
                variant="ghost"
                onClick={() => setProposalStatus(proposal.id, "em-revisao")}
              >
                Reabrir
              </Button>
            ) : null}
          </div>
        </section>

        <aside className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">Histórico</h2>
          <ol className="mt-3 flex flex-col gap-2">
            {[...proposal.versions].reverse().map((version) => (
              <li key={version.id}>
                <button
                  type="button"
                  onClick={() => setViewingId(version.id)}
                  className={cn(
                    "w-full rounded-lg border px-3 py-2 text-left",
                    viewing.id === version.id && "border-copper",
                  )}
                >
                  <span className="block text-sm font-medium">
                    Versão {version.number}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {version.author} · {formatDateTime(version.createdAt)}
                  </span>
                  <span className="mt-1 block text-xs leading-5">{version.note}</span>
                </button>
              </li>
            ))}
          </ol>
          {!isLatest && can("propostas") && proposal.status !== "submetida" ? (
            <Button
              className="mt-3 w-full"
              variant="outline"
              onClick={() => {
                restoreProposalVersion(proposal.id, viewing.id)
                toast.success(`Versão ${viewing.number} restaurada como nova versão.`)
              }}
            >
              Restaurar como nova versão
            </Button>
          ) : null}
        </aside>
      </div>
    </div>
  )
}

function safeCover(tender: Tender) {
  try {
    return coverageFor(tender)
  } catch {
    return null
  }
}
