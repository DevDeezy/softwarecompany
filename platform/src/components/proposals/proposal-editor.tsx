"use client"

import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { StatusPill, UpgradeNote } from "@/components/common"
import { ProposalWord } from "@/components/proposals/proposal-word"
import { ProposalTools } from "@/components/proposals/proposal-tools"
import { ContextChatDrawer } from "@/components/assistant/context-chat-drawer"
import { AssistantLauncherButton } from "@/components/assistant/assistant-launcher-button"
import { ProposalAiGenerate } from "@/components/proposals/proposal-ai-generate"
import { downloadDeadlineIcs } from "@/lib/calendar-ics"
import { BackLink } from "@/components/shell/back-link"
import { FieldSelect } from "@/components/field-select"
import { MessageCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { formatDateTime } from "@/lib/format"
import { PROPOSAL_STATUS_LABEL, toneForProposal } from "@/lib/labels"
import { tenderPath } from "@/lib/paths"
import {
  formatProposalTitle,
  listDocuments,
  readLayout,
  sanitizeHtml,
  sectionHtml,
  writeDocuments,
  writeLayout,
  type ProposalDocument,
  type ProposalLayout,
} from "@/lib/proposal-document"
import { separateEmbeddedDocuments } from "@/lib/proposal-separate"
import { documentDocx, downloadBlob, zipFiles } from "@/lib/proposal-export"
import { downloadProposalPdf } from "@/lib/proposal-pdf"
import { coverageFor } from "@/lib/queries"
import { getPublicTenderReference, replaceInternalTenderId } from "@/lib/tender-reference"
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
  const [previewScope, setPreviewScope] = useState<"documento" | "proposta">("documento")
  const [newTitle, setNewTitle] = useState("")
  const [dirty, setDirty] = useState(false)
  const [alvaraOpen, setAlvaraOpen] = useState(false)
  const [pdfMenu, setPdfMenu] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [desktopAssistant, setDesktopAssistant] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [fillRequest, setFillRequest] = useState<{ documentId: string; nonce: number } | null>(null)
  const [checklist, setChecklist] = useState<{ id: string; label: string; done: boolean; custom: boolean }[]>([])
  const [attachments, setAttachments] = useState<{ id: string; name: string; typeLabel: string; validityLabel: string; expiresAt: string | null }[]>([])
  const [qualifications, setQualifications] = useState<{ subcategoryId: string; classe: number }[]>([])
  const newTitleRef = useRef<HTMLInputElement>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  const tenderId = remote?.tenderId ?? ""

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)")
    const stored = window.localStorage.getItem("portico.proposalAssistantOpen")
    setDesktopAssistant(media.matches)
    if (stored === "0") setAssistantOpen(false)
    else if (stored === "1") setAssistantOpen(true)
    else setAssistantOpen(media.matches)
    const onChange = () => setDesktopAssistant(media.matches)
    media.addEventListener("change", onChange)
    return () => media.removeEventListener("change", onChange)
  }, [])

  function setAssistant(open: boolean) {
    setAssistantOpen(open)
    window.localStorage.setItem("portico.proposalAssistantOpen", open ? "1" : "0")
  }

  useEffect(() => {
    const controller = new AbortController()
    fetchProposal(id, controller.signal)
      .then((body) => {
        if (!controller.signal.aborted) {
          setRemote(body.proposal)
          setChecklist(body.proposal.checklist ?? [])
          setAttachments(body.proposal.attachments ?? [])
        }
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
        if (!controller.signal.aborted) {
          setCompany({ name: body.company.name, nipc: body.company.nipc })
          setQualifications(body.qualifications)
        }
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
    const listed = listDocuments(sections)
    const repaired = separateEmbeddedDocuments(sections, listed)
    setBuffer(repaired.sections)
    setDocuments(listed)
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
  const canEdit = can("propostas") && isLatest
  const rawSections = isLatest && buffer ? buffer : viewing.sections
  const publicReference = tender ? getPublicTenderReference(tender) : ""
  const sections = tender && tenderId
    ? Object.fromEntries(Object.entries(rawSections).map(([key, value]) => [
        key,
        key === "__documents" ? value : replaceInternalTenderId(value, tenderId, publicReference),
      ]))
    : rawSections
  const visibleDocuments = isLatest ? documents : listDocuments(viewing.sections)
  const activeDocument = visibleDocuments.find((document) => document.id === active) ?? visibleDocuments[0]
  const cover = tender && tender.subcategoryId ? safeCover(tender, qualifications) : null
  const proposalId = remote.id
  const proposalTitle = formatProposalTitle(remote.title)
  function startFill(documentId: string) {
    setActive(documentId)
    setAssistant(true)
    setFillRequest({ documentId, nonce: Date.now() })
  }
  function currentSections() {
    const html = editorRef.current ? sanitizeHtml(editorRef.current.innerHTML) : sections[active] ?? ""
    const source = { ...(buffer ?? sections), [active]: html }
    const cleaned = tender && tenderId
      ? Object.fromEntries(Object.entries(source).map(([key, value]) => [
          key,
          key === "__documents" ? value : replaceInternalTenderId(value, tenderId, getPublicTenderReference(tender)),
        ]))
      : source
    return writeLayout(writeDocuments(cleaned, documents), layout)
  }

  function saveVersion(nextSections = currentSections(), nextNote = note || "Versão guardada.") {
    patchProposal(proposalId, { sections: nextSections, note: nextNote })
      .then((body) => {
        setRemote(body.proposal)
        setChecklist(body.proposal.checklist ?? [])
        setAttachments(body.proposal.attachments ?? [])
        setNote("")
        setDirty(false)
        toast.success("Nova versão guardada.")
      })
      .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar."))
  }

  function exportPdf(scope: "documento" | "proposta") {
    void exportPdfFile(scope)
  }

  function exportDocx(all: boolean) {
    const source = currentSections()
    const docs = all
      ? listDocuments(source)
      : activeDocument ? [activeDocument] : []
    const files = docs.map((document) => ({
      name: `${document.title.replace(/[^\w.-]+/g, "-").slice(0, 60) || "documento"}.docx`,
      data: documentDocx(document.title, source[document.id] ?? ""),
    }))
    if (files.length === 1) downloadBlob(new Blob([files[0].data], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), files[0].name)
    else downloadBlob(new Blob([zipFiles(files)]), "proposta-documentos.zip")
  }

  async function exportZip() {
    exportDocx(true)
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
        tenderReference: tender ? getPublicTenderReference(tender) : "",
        tenderTitle: tender?.title ?? "",
        authority: tender?.entity ?? "",
        municipality: tender?.concelho ?? "",
        documents: docs,
        annexes: attachments,
        layout,
      },
      `${proposalTitle.replace(/[^\w.-]+/g, "-").slice(0, 80) || "proposta"}.pdf`,
    )
  }

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-[110rem] flex-col gap-2 overflow-hidden" data-proposal-workspace="">
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <BackLink fallback="/propostas/" className="text-sm text-muted-foreground underline-offset-4 hover:underline">
            Voltar às propostas
          </BackLink>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-lg tracking-tight">{proposalTitle}</h1>
            <StatusPill tone={toneForProposal(remote.status)}>{PROPOSAL_STATUS_LABEL[remote.status]}</StatusPill>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {tender ? (
              <Link href={tenderPath(tender.id)} className="underline-offset-4 hover:underline">
                {tender.reference} · {tender.concelho || tender.entity}
              </Link>
            ) : (
              "Concurso removido da base"
            )}
            {" · "}versão {viewing.versionNumber} de {versions.length}
            {" · "}
            {viewing.author || "Conta"}, {formatDateTime(viewing.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ProposalAiGenerate
            proposalId={remote.id}
            sectionKey={activeDocument?.id ?? active}
            disabled={!canEdit}
            onGenerated={async () => {
              const body = await fetchProposal(remote.id)
              setRemote(body.proposal)
              setChecklist(body.proposal.checklist ?? [])
              setAttachments(body.proposal.attachments ?? [])
              setDirty(false)
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={!canEdit || !activeDocument}
            onClick={() => activeDocument && startFill(activeDocument.id)}
          >
            <MessageCircle className="size-4" />
            Preencher com IA (perguntas)
          </Button>
          <Button type="button" variant="outline" onClick={() => setAssistant(true)}>
            Assistente IA
          </Button>
          {tender?.deadline ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => downloadDeadlineIcs({
                uid: remote.id,
                title: tender.title,
                reference: tender.reference,
                authority: tender.entity,
                deadline: tender.deadline,
                deadlineTime: tender.deadlineTime,
              })}
            >
              Adicionar ao calendário (.ics)
            </Button>
          ) : null}
          {can("propostas") ? (
            <select
              aria-label="Estado"
              className="h-9 rounded-md border bg-card px-2 text-sm"
              value={remote.status}
              onChange={(event) => {
                const status = event.target.value
                patchProposal(remote.id, { status })
                  .then((body) => {
                    setRemote(body.proposal)
                    toast.success(`Estado atualizado para ${PROPOSAL_STATUS_LABEL[status as ProposalStatus]}.`)
                  })
                  .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível atualizar o estado."))
              }}
            >
              {(["rascunho", "em-revisao", "submetida", "ganha", "perdida"] as ProposalStatus[]).map((status) => (
                <option key={status} value={status}>{PROPOSAL_STATUS_LABEL[status]}</option>
              ))}
            </select>
          ) : null}
          <div className="relative">
            <div className="flex">
              <Button type="button" variant="outline" className="rounded-r-none" onClick={() => exportPdf("proposta")}>
                Descarregar PDF
              </Button>
              <Button type="button" variant="outline" className="rounded-l-none px-2" aria-label="Mais opções de PDF" onClick={() => setPdfMenu((open) => !open)}>
                ▾
              </Button>
            </div>
            {pdfMenu ? (
              <div className="absolute right-0 z-20 mt-1 min-w-56 rounded-md border bg-white py-1 shadow-md">
                <button type="button" className="block w-full px-3 py-1.5 text-left text-sm hover:bg-muted" onClick={() => { exportPdf("documento"); setPdfMenu(false) }}>
                  Descarregar PDF do documento
                </button>
                <button type="button" className="block w-full px-3 py-1.5 text-left text-sm hover:bg-muted" onClick={() => { exportDocx(false); setPdfMenu(false) }}>
                  Descarregar Word do documento
                </button>
                <button type="button" className="block w-full px-3 py-1.5 text-left text-sm hover:bg-muted" onClick={() => { void exportZip(); setPdfMenu(false) }}>
                  Descarregar ZIP de todos os documentos
                </button>
              </div>
            ) : null}
          </div>
          {can("propostas") && !locked ? (
            <Button
              type="button"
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
              type="button"
              variant="outline"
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

      {!can("propostas") ? (
        <UpgradeNote minPlan="plus">
          Pode ler o rascunho. Editar, guardar versões e exportar exige o plano Plus e um perfil de gestor ou administrador.
        </UpgradeNote>
      ) : null}
      {locked ? (
        <p className="inline-flex w-fit rounded-full bg-[#f1f5f9] px-3 py-1 text-xs text-[#475569]">
          {PROPOSAL_STATUS_LABEL[remote.status]} · o documento continua editável
        </p>
      ) : null}
      {cover && !cover.ok ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p>{cover.reason}</p>
            <Button type="button" size="sm" variant="outline" onClick={() => setAlvaraOpen((open) => !open)}>
              Ver detalhes
            </Button>
          </div>
          {alvaraOpen ? (
            <div className="mt-2 border-t border-amber-200 pt-2 text-xs">
              <p>Exigido no anúncio: {tender?.subcategoryId || "categoria por indicar"} · classe {tender?.alvaraClass || "por indicar"}.</p>
              <p className="mt-1">O alvará da empresa não cobre este requisito. Atualize as habilitações em Definições.</p>
              <Link href="/definicoes/" className="mt-1 inline-block underline underline-offset-4">Abrir Definições</Link>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className={assistantOpen && desktopAssistant ? "grid min-h-0 flex-1 gap-3 overflow-hidden lg:grid-cols-[220px_minmax(0,1fr)_340px]" : "grid min-h-0 flex-1 gap-3 overflow-hidden lg:grid-cols-[220px_minmax(0,1fr)]"}>
        <div className="flex min-h-0 min-w-0 flex-col overflow-y-auto rounded-xl border bg-card p-3">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-medium">Documentos</h2>
            {canEdit ? (
              <button type="button" className="rounded-md px-2 text-lg leading-none text-[#185abd]" aria-label="Novo documento" onClick={() => newTitleRef.current?.focus()}>
                +
              </button>
            ) : null}
          </div>
          {visibleDocuments.length === 0 ? (
            <p className="px-1 py-3 text-sm text-muted-foreground">Não há documentos. Adicione um documento para começar a proposta.</p>
          ) : visibleDocuments.map((document) => (
            <div key={document.id} className="group">
              <button
                type="button"
                onClick={() => setActive(document.id)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-full px-3 py-2 text-left text-sm",
                  activeDocument?.id === document.id ? "bg-[#185abd] text-white" : "hover:bg-muted",
                )}
              >
                <span aria-hidden>▤</span>
                <span className="min-w-0 truncate">{document.title}</span>
              </button>
              {canEdit && activeDocument?.id === document.id ? (
                <div className="flex flex-col gap-1 px-1 py-1">
                  <button
                    type="button"
                    className="inline-flex items-center justify-center gap-1 rounded-full border border-[#185abd] px-2 py-1 text-xs font-medium text-[#185abd]"
                    onClick={() => startFill(document.id)}
                  >
                    <MessageCircle className="size-3.5" />
                    Preencher com IA (perguntas)
                  </button>
                  <div className="flex gap-2 px-1">
                  <button type="button" className="text-xs underline" onClick={() => {
                    const title = window.prompt("Novo título", document.title)?.trim()
                    if (!title) return
                    const nextDocs = documents.map((item) => (item.id === document.id ? { ...item, title } : item))
                    setDocuments(nextDocs)
                    setBuffer(writeLayout(writeDocuments({ ...(buffer ?? sections) }, nextDocs), layout))
                    setDirty(true)
                  }}>Mudar o nome</button>
                  <button type="button" className="text-xs underline" onClick={() => {
                    const index = documents.findIndex((item) => item.id === document.id)
                    const nextDocs = documents.filter((item) => item.id !== document.id)
                    const nextSections = { ...(buffer ?? sections) }
                    delete nextSections[document.id]
                    setDocuments(nextDocs)
                    setBuffer(writeLayout(writeDocuments(nextSections, nextDocs), layout))
                    setActive(nextDocs[index]?.id ?? nextDocs[index - 1]?.id ?? nextDocs[0]?.id ?? "")
                    setDirty(true)
                  }}>Remover</button>
                  </div>
                </div>
              ) : null}
            </div>
          ))}
          {canEdit ? (
            <div className="mt-auto flex flex-col gap-2 pt-3">
              <Input ref={newTitleRef} value={newTitle} onChange={(event) => setNewTitle(event.target.value)} placeholder="Título do novo documento" className="h-9" />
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
                  setDirty(true)
                }}
              >
                + Novo documento
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => document.getElementById("anexar-cofre")?.click()}>
                Anexar do Cofre
              </Button>
            </div>
          ) : null}
          <button type="button" className="mt-3 text-left text-xs font-medium text-[#185abd]" onClick={() => setToolsOpen((open) => !open)}>
            {toolsOpen ? "Ocultar ferramentas" : "Ferramentas da proposta"}
          </button>
          {toolsOpen ? (
            <div className="mt-2 flex flex-col gap-3">
              <ProposalNotes proposalId={proposalId} documentId={activeDocument?.id ?? ""} canEdit={canEdit} />
              <ProposalTools
                proposalId={proposalId}
                canEdit={canEdit}
                activeId={activeDocument?.id ?? "identificacao"}
                activeTitle={activeDocument?.title ?? "Documento"}
                sections={sections}
                checklist={checklist}
                attachments={attachments}
                onChecklist={setChecklist}
                onAttachments={setAttachments}
                onApplySections={(next, nextNote) => saveVersion(next, nextNote)}
              />
              <div className="rounded-xl border bg-card p-3">
                <h2 className="text-sm font-medium">Histórico</h2>
                <ol className="mt-3 flex flex-col gap-2">
                  {[...versions].reverse().slice(0, historyOpen ? versions.length : 4).map((version) => (
                    <li key={version.id}>
                      <button type="button" onClick={() => setViewingId(version.id)} className={cn("w-full rounded-lg border px-3 py-2 text-left", viewing.id === version.id ? "border-[#185abd]" : "border-transparent hover:bg-muted")}>
                        <span className="text-sm font-medium">Versão {version.versionNumber}</span>
                        <span className="mt-1 block text-xs leading-5">{version.note}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          ) : null}
        </div>

        <div className="grid min-h-0 min-w-0 gap-4 overflow-hidden">
          <ProposalWord
            canEdit={canEdit}
            header={{
              companyName: company.name,
              nipc: company.nipc,
              title: remote.title,
              tenderReference: tender ? getPublicTenderReference(tender) : "",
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
            dirty={dirty}
            note={note}
            onNote={setNote}
            onSections={(next) => {
              setBuffer(writeLayout(writeDocuments(next, documents), layout))
              setDirty(true)
            }}
            onLayout={(next) => {
              setLayout(next)
              setBuffer((current) => writeLayout(current ?? sections, next))
              setDirty(true)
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
        </div>

        {assistantOpen ? (
          <div className={desktopAssistant ? "hidden min-h-0 overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white lg:block" : "contents"}>
            <ContextChatDrawer
              scope="proposal"
              id={remote.id}
              documentId={activeDocument?.id}
              documentTitle={activeDocument?.title}
              documentHtml={sections[activeDocument?.id ?? ""] ?? ""}
              checklist={checklist}
              layout={desktopAssistant ? "docked" : "overlay"}
              open={assistantOpen}
              onOpenChange={setAssistant}
              onCollapse={() => setAssistant(false)}
              fillRequest={fillRequest}
              canInsert={canEdit}
              onGenerateDocument={async () => {
                const body = await fetchProposal(remote.id)
                setRemote(body.proposal)
                setDirty(false)
              }}
              onProposalUpdated={async () => {
                const body = await fetchProposal(remote.id)
                setRemote(body.proposal)
                setDirty(false)
              }}
              onInsert={(text) => {
                const activeId = activeDocument?.id ?? active
                const current = sections[activeId] ?? "<p></p>"
                const escaped = text
                  .replace(/&/g, "&amp;")
                  .replace(/</g, "&lt;")
                  .replace(/>/g, "&gt;")
                  .replace(/\n/g, "<br/>")
                const next = writeLayout(writeDocuments({ ...currentSections(), [activeId]: `${current}<p>${escaped}</p>` }, documents), layout)
                setBuffer(next)
                setDirty(true)
                saveVersion(next, "Texto inserido a partir do assistente.")
              }}
            />
          </div>
        ) : (
          <span className="lg:hidden">
            <AssistantLauncherButton onClick={() => setAssistant(true)} />
          </span>
        )}
      </div>
    </div>
  )
}

function ProposalNotes({ proposalId, documentId, canEdit }: { proposalId: string; documentId: string; canEdit: boolean }) {
  const [body, setBody] = useState("")
  const [documentNote, setDocumentNote] = useState("")
  const [documentNotes, setDocumentNotes] = useState<Record<string, string>>({})
  const [status, setStatus] = useState("")
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const token = window.localStorage.getItem("portico.apiToken")
    fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ""}/api/v1/proposals/${proposalId}/notes`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    })
      .then((response) => response.json())
      .then((payload: { notes?: { body?: string; documentNotes?: Record<string, string> } }) => {
        setBody(payload.notes?.body ?? "")
        setDocumentNotes(payload.notes?.documentNotes ?? {})
        setLoaded(true)
      })
      .catch(() => setLoaded(true))
  }, [proposalId])

  useEffect(() => {
    setDocumentNote(documentNotes[documentId] ?? "")
  }, [documentId, documentNotes])

  useEffect(() => {
    if (!canEdit || !loaded) return
    const handle = window.setTimeout(() => {
      const token = window.localStorage.getItem("portico.apiToken")
      const nextNotes = { ...documentNotes, [documentId]: documentNote }
      fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ""}/api/v1/proposals/${proposalId}/notes`, {
        method: "PUT",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ body, documentNotes: nextNotes }),
      })
        .then((response) => {
          if (response.ok) setStatus("Notas guardadas")
        })
        .catch(() => setStatus("Não foi possível guardar as notas."))
    }, 600)
    return () => window.clearTimeout(handle)
  }, [body, documentNote, documentId, documentNotes, proposalId, canEdit, loaded])

  return (
    <section className="rounded-xl border bg-card p-3">
      <h2 className="text-sm font-medium">Notas</h2>
      <textarea
        value={body}
        disabled={!canEdit}
        onChange={(event) => setBody(event.target.value)}
        placeholder="Notas desta proposta"
        className="mt-2 min-h-20 w-full rounded-md border px-2 py-1 text-sm"
      />
      <textarea
        value={documentNote}
        disabled={!canEdit}
        onChange={(event) => setDocumentNote(event.target.value)}
        placeholder="Notas deste documento"
        className="mt-2 min-h-16 w-full rounded-md border px-2 py-1 text-sm"
      />
      {status ? <p className="mt-1 text-xs text-muted-foreground">{status}</p> : null}
    </section>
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

function safeCover(tender: Tender, qualifications: { subcategoryId: string; classe: number }[]) {
  try {
    return coverageFor(tender, qualifications)
  } catch {
    return null
  }
}
