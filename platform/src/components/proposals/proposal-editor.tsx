"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { StatusPill, UpgradeNote } from "@/components/common"
import { BackLink } from "@/components/shell/back-link"
import { FieldSelect } from "@/components/field-select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { PROPOSAL_SECTIONS } from "@/lib/draft"
import { formatDateTime } from "@/lib/format"
import { PROPOSAL_STATUS_LABEL, toneForProposal } from "@/lib/labels"
import { tenderPath } from "@/lib/paths"
import { coverageFor } from "@/lib/queries"
import { ApiError, fetchProposal, fetchRemoteTender, patchProposal } from "@/lib/remote-api"
import type { ProposalStatus, Tender } from "@/lib/types"
import { useWorkspace } from "@/lib/workspace"
import { cn } from "@/lib/utils"
import type { SectionId } from "@/lib/types"

export function ProposalEditor({ id }: { id: string }) {
  const { can } = useWorkspace()
  const [remote, setRemote] = useState<Awaited<ReturnType<typeof fetchProposal>>["proposal"] | null>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetchProposal(id, controller.signal)
      .then((body) => {
        if (!controller.signal.aborted) setRemote(body.proposal)
      })
      .catch(() => {
        if (!controller.signal.aborted) setMissing(true)
      })
    return () => controller.abort()
  }, [id])
  const proposal = remote
    ? {
        id: remote.id,
        title: remote.title,
        status: remote.status,
        tenderId: remote.tenderId,
        versions: remote.versions.map((version) => ({
          id: version.id,
          number: version.versionNumber,
          createdAt: version.createdAt,
          author: version.author || "Conta",
          note: version.note || "",
          sections: {
            identificacao: version.sections.identificacao ?? "",
            preco: version.sections.preco ?? "",
            memoria: version.sections.memoria ?? "",
            meios: version.sections.meios ?? "",
            seguranca: version.sections.seguranca ?? "",
            declaracoes: version.sections.declaracoes ?? "",
          },
        })),
      }
    : null
  const latest = proposal?.versions[proposal.versions.length - 1]
  const [viewingId, setViewingId] = useState<string | null>(null)
  const [note, setNote] = useState("")
  const [active, setActive] = useState<SectionId>("identificacao")
  const [buffer, setBuffer] = useState<Record<SectionId, string> | null>(null)
  const [bufferFor, setBufferFor] = useState<string | null>(null)
  const [tender, setTender] = useState<Tender | null>(null)
  const tenderId = remote?.tenderId ?? ""

  useEffect(() => {
    if (!tenderId) {
      setTender(null)
      return
    }
    const controller = new AbortController()
    fetchRemoteTender(tenderId, controller.signal)
      .then((row) => {
        if (!controller.signal.aborted) setTender(row)
      })
      .catch(() => {
        if (!controller.signal.aborted) setTender(null)
      })
    return () => controller.abort()
  }, [tenderId])

  if (!proposal || !latest) {
    return (
      <div className="mx-auto max-w-xl">
        <h1 className="font-heading text-3xl">{missing ? "Proposta não encontrada" : "A carregar…"}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {missing ? "Esta proposta não está nesta conta." : "A ler a proposta guardada."}
        </p>
        <BackLink fallback="/propostas/" className="mt-4 inline-block text-sm underline">
          Voltar às propostas
        </BackLink>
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
  const locked = proposal.status === "submetida" || proposal.status === "ganha" || proposal.status === "perdida"
  const canEdit = can("propostas") && !locked && isLatest
  const sections = isLatest && buffer ? buffer : viewing.sections
  const cover = tender && tender.subcategoryId ? safeCover(tender) : null
  const activeSection = PROPOSAL_SECTIONS.find((section) => section.id === active)

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <div>
        <BackLink
          fallback="/propostas/"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Voltar às propostas
        </BackLink>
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
      {locked ? (
        <p className="rounded-xl bg-muted px-4 py-3 text-sm">
          Esta proposta está {PROPOSAL_STATUS_LABEL[proposal.status].toLocaleLowerCase("pt-PT")}. O texto fica só de leitura até voltar a uma fase de trabalho.
        </p>
      ) : null}
      {can("propostas") ? (
        <FieldSelect
          label="Estado"
          value={proposal.status}
          onChange={(status) => {
            patchProposal(proposal.id, { status })
              .then((body) => {
                setRemote(body.proposal)
                toast.success(`Estado atualizado para ${PROPOSAL_STATUS_LABEL[status as ProposalStatus]}.`)
              })
              .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível atualizar o estado."))
          }}
          options={(["rascunho", "em-revisao", "submetida", "ganha", "perdida"] as ProposalStatus[]).map((status) => ({
            value: status,
            label: PROPOSAL_STATUS_LABEL[status],
          }))}
        />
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
                  patchProposal(proposal.id, { sections: buffer, note: note || "Versão guardada." })
                    .then((body) => {
                      setRemote(body.proposal)
                      setNote("")
                      toast.success("Nova versão guardada.")
                    })
                    .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar."))
                }}
              >
                Guardar versão
              </Button>
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => downloadProposal(proposal.title, sections)}
            >
              Descarregar texto
            </Button>
            {can("propostas") && !locked ? (
              <Button
                variant="ghost"
                onClick={() => {
                  patchProposal(proposal.id, { status: "submetida" })
                    .then((body) => {
                      setRemote(body.proposal)
                      toast.success("Marcada como submetida.")
                    })
                    .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível atualizar."))
                }}
              >
                Marcar como submetida
              </Button>
            ) : null}
            {can("propostas") && locked ? (
              <Button
                variant="ghost"
                onClick={() => {
                  patchProposal(proposal.id, { status: "em-revisao" })
                    .then((body) => setRemote(body.proposal))
                    .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível reabrir."))
                }}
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
          {!isLatest && can("propostas") && !locked ? (
            <Button
              className="mt-3 w-full"
              variant="outline"
              onClick={() => {
                patchProposal(proposal.id, {
                  sections: viewing.sections,
                  note: `Restaurada a partir da versão ${viewing.number}.`,
                })
                  .then((body) => {
                    setRemote(body.proposal)
                    toast.success(`Versão ${viewing.number} restaurada como nova versão.`)
                  })
                  .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível restaurar."))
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

function downloadProposal(title: string, sections: Record<SectionId, string>) {
  const text = PROPOSAL_SECTIONS.map((section) => `${section.title}\n${sections[section.id] ?? ""}`).join("\n\n")
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = `${title.replace(/[^\w.-]+/g, "-").slice(0, 80) || "proposta"}.txt`
  link.click()
  URL.revokeObjectURL(url)
}

function safeCover(tender: Tender) {
  try {
    return coverageFor(tender)
  } catch {
    return null
  }
}
