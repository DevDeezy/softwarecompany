"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { StatusPill, UpgradeNote } from "@/components/common"
import { ProposalWord } from "@/components/proposals/proposal-word"
import { BackLink } from "@/components/shell/back-link"
import { FieldSelect } from "@/components/field-select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatDateTime } from "@/lib/format"
import { PROPOSAL_STATUS_LABEL, toneForProposal } from "@/lib/labels"
import { tenderPath } from "@/lib/paths"
import {
  listDocuments,
  readLayout,
  sanitizeHtml,
  sectionHtml,
  writeDocuments,
  writeLayout,
  type ProposalDocument,
  type ProposalLayout,
} from "@/lib/proposal-document"
import { downloadProposalPdf } from "@/lib/proposal-pdf"
import { coverageFor } from "@/lib/queries"
import { ApiError, fetchCompany, fetchProposal, fetchRemoteTender, patchProposal } from "@/lib/remote-api"
import type { ProposalStatus, Tender } from "@/lib/types"
import { useWorkspace } from "@/lib/workspace"
import { cn } from "@/lib/utils"

type ViewMode = "editar" | "previsualizar" | "lado"

export function ProposalEditor({ id }: { id: string }) {
  const { can } = useWorkspace()
  const [remote, setRemote] = useState<Awaited<ReturnType<typeof fetchProposal>>["proposal"] | null>(null)
  const [missing, setMissing] = useState(false)
  const [company, setCompany] = useState({ name: "", nipc: "" })
  const [viewingId, setViewingId] = useState<string | null>(null)
  const [note, setNote] = useState("")
  const [active, setActive] = useState("identificacao")
  const [buffer, setBuffer] = useState<Record<string, string> | null>(null)
  const [documents, setDocuments] = useState<ProposalDocument[]>([])
  const [bufferFor, setBufferFor] = useState<string | null>(null)
  const [tender, setTender] = useState<Tender | null>(null)
  const [mode, setMode] = useState<ViewMode>("editar")
  const [zoom, setZoom] = useState(1)
  const [layout, setLayout] = useState<ProposalLayout>(readLayout({}))
  const [previewScope, setPreviewScope] = useState<"documento" | "proposta">("proposta")
  const [newTitle, setNewTitle] = useState("")
  const editorRef = useRef<HTMLDivElement>(null)
  const tenderId = remote?.tenderId ?? ""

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

  useEffect(() => {
    const controller = new AbortController()
    fetchCompany()
      .then((body) => {
        if (!controller.signal.aborted) setCompany({ name: body.company.name, nipc: body.company.nipc })
      })
      .catch(() => {
        if (!controller.signal.aborted) setCompany({ name: "", nipc: "" })
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!tenderId) return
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

  const versions = remote?.versions ?? []
  const latest = versions[versions.length - 1]
  if (latest && bufferFor !== latest.id) {
    const sections = latest.sections ?? {}
    setBufferFor(latest.id)
    setBuffer(sections)
    setDocuments(listDocuments(sections))
    setLayout(readLayout(sections))
    setViewingId(latest.id)
    setActive(listDocuments(sections)[0]?.id ?? "identificacao")
  }

  if (!remote || !latest) {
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

  const viewing = versions.find((version) => version.id === (viewingId ?? latest.id)) ?? latest
  const isLatest = viewing.id === latest.id
  const locked = remote.status === "submetida" || remote.status === "ganha" || remote.status === "perdida"
  const canEdit = can("propostas") && !locked && isLatest
  const sections = isLatest && buffer ? buffer : viewing.sections
  const visibleDocuments = isLatest ? documents : listDocuments(viewing.sections)
  const activeDocument = visibleDocuments.find((document) => document.id === active) ?? visibleDocuments[0]
  const cover = tender && tender.subcategoryId ? safeCover(tender) : null
  const proposalId = remote.id
  const proposalTitle = remote.title
  function currentSections() {
    const html = editorRef.current ? sanitizeHtml(editorRef.current.innerHTML) : sections[active] ?? ""
    return writeLayout(writeDocuments({ ...(buffer ?? sections), [active]: html }, documents), layout)
  }

  function saveVersion(nextSections = currentSections(), nextNote = note || "Versão guardada.") {
    patchProposal(proposalId, { sections: nextSections, note: nextNote })
      .then((body) => {
        setRemote(body.proposal)
        setNote("")
        toast.success("Nova versão guardada.")
      })
      .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar."))
  }

  function exportPdf(scope: "documento" | "proposta") {
    void exportPdfFile(scope)
  }

  async function exportPdfFile(scope: "documento" | "proposta") {
    const source = currentSections()
    const docs = scope === "documento" && activeDocument
      ? [{ title: activeDocument.title, html: sectionHtml(source[activeDocument.id]) }]
      : listDocuments(source).map((document) => ({ title: document.title, html: sectionHtml(source[document.id]) }))
    await downloadProposalPdf(
      {
        title: proposalTitle,
        companyName: company.name,
        nipc: company.nipc,
        tenderReference: tender?.reference ?? "",
        tenderTitle: tender?.title ?? "",
        authority: tender?.entity ?? "",
        municipality: tender?.concelho ?? "",
        documents: docs,
        layout,
      },
      `${proposalTitle.replace(/[^\w.-]+/g, "-").slice(0, 80) || "proposta"}.pdf`,
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-[90rem] flex-col gap-5">
      <div>
        <BackLink fallback="/propostas/" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
          Voltar às propostas
        </BackLink>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-3xl tracking-tight">{remote.title}</h1>
          <StatusPill tone={toneForProposal(remote.status)}>{PROPOSAL_STATUS_LABEL[remote.status]}</StatusPill>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          {tender ? (
            <Link href={tenderPath(tender.id)} className="underline-offset-4 hover:underline">
              {tender.reference} · {tender.entity}
            </Link>
          ) : (
            "Concurso removido da base"
          )}
          {" · "}versão {viewing.versionNumber} de {versions.length}
          {" · "}
          {viewing.author || "Conta"}, {formatDateTime(viewing.createdAt)}
        </p>
      </div>

      {!can("propostas") ? (
        <UpgradeNote minPlan="plus">
          Pode ler o rascunho. Editar, guardar versões e exportar exige o plano Plus e um perfil de gestor ou administrador.
        </UpgradeNote>
      ) : null}
      {locked ? (
        <p className="rounded-xl bg-muted px-4 py-3 text-sm">
          Esta proposta está {PROPOSAL_STATUS_LABEL[remote.status].toLocaleLowerCase("pt-PT")}. O texto fica só de leitura até voltar a uma fase de trabalho.
        </p>
      ) : null}
      {can("propostas") ? (
        <FieldSelect
          label="Estado"
          value={remote.status}
          onChange={(status) => {
            patchProposal(remote.id, { status })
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
      {cover && !cover.ok ? <p className="rounded-xl bg-warning/12 px-4 py-3 text-sm text-warning">{cover.reason}</p> : null}

      <div className="flex flex-wrap items-center gap-2">
        {([
          ["editar", "Editar"],
          ["previsualizar", "Pré-visualizar"],
          ["lado", "Lado a lado"],
        ] as const).map(([value, label]) => (
          <Button key={value} type="button" size="sm" variant={mode === value ? "default" : "outline"} onClick={() => setMode(value)}>
            {label}
          </Button>
        ))}
        <Button type="button" size="sm" variant={previewScope === "documento" ? "default" : "outline"} onClick={() => setPreviewScope("documento")}>
          Documento atual
        </Button>
        <Button type="button" size="sm" variant={previewScope === "proposta" ? "default" : "outline"} onClick={() => setPreviewScope("proposta")}>
          Proposta completa
        </Button>
        <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
          Zoom
          <input type="range" min={0.5} max={1} step={0.05} value={zoom} onChange={(event) => setZoom(Number(event.target.value))} />
        </label>
      </div>

      <div className="grid gap-4 xl:grid-cols-[15rem_minmax(0,1fr)_16rem]">
        <div className="flex flex-col gap-1">
          {visibleDocuments.map((document) => (
            <button
              key={document.id}
              type="button"
              onClick={() => {
                if (canEdit && editorRef.current && buffer) {
                  setBuffer({ ...buffer, [active]: sanitizeHtml(editorRef.current.innerHTML) })
                }
                setActive(document.id)
              }}
              className={cn(
                "rounded-lg px-3 py-2 text-left text-sm",
                activeDocument?.id === document.id ? "bg-primary text-primary-foreground" : "hover:bg-muted",
              )}
            >
              {document.title}
            </button>
          ))}
          {canEdit ? (
            <div className="mt-2 flex flex-col gap-2">
              <Input value={newTitle} onChange={(event) => setNewTitle(event.target.value)} placeholder="Título do novo documento" className="h-9" />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const title = newTitle.trim()
                  if (title.length < 2) {
                    toast.error("Dê um título ao documento.")
                    return
                  }
                  const id = `custom-${crypto.randomUUID()}`
                  const nextDocs = [...documents, { id, title, custom: true }]
                  const nextSections = writeDocuments({ ...(buffer ?? sections), [active]: editorRef.current ? sanitizeHtml(editorRef.current.innerHTML) : sections[active] ?? "", [id]: "<p></p>" }, nextDocs)
                  setDocuments(nextDocs)
                  setBuffer(nextSections)
                  setActive(id)
                  setNewTitle("")
                }}
              >
                + Novo documento
              </Button>
              {activeDocument?.custom ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const title = window.prompt("Novo título", activeDocument.title)?.trim()
                      if (!title) return
                      setDocuments((current) => current.map((document) => (document.id === activeDocument.id ? { ...document, title } : document)))
                    }}
                  >
                    Mudar o nome
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const nextDocs = documents.filter((document) => document.id !== activeDocument.id)
                      const nextSections = { ...(buffer ?? sections) }
                      delete nextSections[activeDocument.id]
                      setDocuments(nextDocs)
                      setBuffer(writeDocuments(nextSections, nextDocs))
                      setActive(nextDocs[0]?.id ?? "identificacao")
                    }}
                  >
                    Remover documento
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="grid min-w-0 gap-4">
          <ProposalWord
            canEdit={canEdit}
            header={{
              companyName: company.name,
              nipc: company.nipc,
              title: remote.title,
              tenderReference: tender?.reference ?? "",
              tenderTitle: tender?.title ?? "",
              authority: tender?.entity ?? "",
              municipality: tender?.concelho ?? "",
              deadline: tender?.deadline ?? "",
            }}
            documents={visibleDocuments}
            sections={sections}
            activeId={activeDocument?.id ?? "identificacao"}
            layout={layout}
            zoom={zoom}
            mode={mode}
            scope={previewScope}
            onActive={setActive}
            onSections={(next) => setBuffer(writeLayout(next, layout))}
            onLayout={(next) => {
              setLayout(next)
              setBuffer((current) => writeLayout(current ?? sections, next))
            }}
            onZoom={setZoom}
            onMode={setMode}
            onScope={setPreviewScope}
            onSave={() => saveVersion()}
            onNewDocument={() => {
              const title = window.prompt("Título do novo documento")?.trim()
              if (!title) return
              const id = `custom-${crypto.randomUUID()}`
              const nextDocs = [...documents, { id, title, custom: true }]
              setDocuments(nextDocs)
              setBuffer(writeLayout(writeDocuments({ ...(buffer ?? sections), [id]: "<p></p>" }, nextDocs), layout))
              setActive(id)
            }}
            onPdfDocument={() => exportPdf("documento")}
            onPdfAll={() => exportPdf("proposta")}
          />
          <div className="flex flex-col gap-2 sm:flex-row">
            {canEdit ? (
              <>
                <Input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Nota desta versão (opcional)" />
                <Button className="shrink-0" onClick={() => saveVersion()}>
                  Guardar versão
                </Button>
              </>
            ) : null}
            <Button variant="outline" onClick={() => exportPdf("documento")}>
              Descarregar PDF do documento
            </Button>
            <Button variant="outline" onClick={() => exportPdf("proposta")}>
              Descarregar PDF
            </Button>
            {can("propostas") && !locked ? (
              <Button
                variant="ghost"
                onClick={() => {
                  patchProposal(remote.id, { status: "submetida" })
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
                  patchProposal(remote.id, { status: "em-revisao" })
                    .then((body) => setRemote(body.proposal))
                    .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível reabrir."))
                }}
              >
                Reabrir
              </Button>
            ) : null}
          </div>
        </div>

        <aside className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">Histórico</h2>
          <ol className="mt-3 flex flex-col gap-2">
            {[...versions].reverse().map((version) => (
              <li key={version.id}>
                <button
                  type="button"
                  onClick={() => setViewingId(version.id)}
                  className={cn("w-full rounded-lg border px-3 py-2 text-left", viewing.id === version.id && "border-copper")}
                >
                  <span className="block text-sm font-medium">Versão {version.versionNumber}</span>
                  <span className="block text-xs text-muted-foreground">
                    {version.author || "Conta"} · {formatDateTime(version.createdAt)}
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
              onClick={() => saveVersion(viewing.sections, `Restaurada a partir da versão ${viewing.versionNumber}.`)}
            >
              Restaurar como nova versão
            </Button>
          ) : null}
        </aside>
      </div>
    </div>
  )
}

function FormatToolbar({ editorRef }: { editorRef: React.RefObject<HTMLDivElement | null> }) {
  function command(name: string, value?: string) {
    editorRef.current?.focus()
    document.execCommand(name, false, value)
  }
  const buttons: { label: string; run: () => void }[] = [
    { label: "Título", run: () => command("formatBlock", "h2") },
    { label: "Subtítulo", run: () => command("formatBlock", "h3") },
    { label: "Texto", run: () => command("formatBlock", "p") },
    { label: "Negrito", run: () => command("bold") },
    { label: "Itálico", run: () => command("italic") },
    { label: "Sublinhado", run: () => command("underline") },
    { label: "Lista", run: () => command("insertUnorderedList") },
    { label: "Numeração", run: () => command("insertOrderedList") },
    { label: "Esquerda", run: () => command("justifyLeft") },
    { label: "Centro", run: () => command("justifyCenter") },
    { label: "Direita", run: () => command("justifyRight") },
    { label: "Justificado", run: () => command("justifyFull") },
    { label: "Linha", run: () => command("insertHorizontalRule") },
  ]
  return (
    <div className="mt-3 flex flex-wrap gap-1">
      {buttons.map((button) => (
        <Button key={button.label} type="button" size="sm" variant="outline" onClick={button.run}>
          {button.label}
        </Button>
      ))}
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
