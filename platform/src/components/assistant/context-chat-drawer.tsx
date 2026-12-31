"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Bot, Paperclip, Send, Sparkles, X } from "lucide-react"
import { generateProposalAi } from "@/lib/remote-api"
import { applyInsert, planFromMessage, type InsertPlan } from "@/lib/proposal-insert"
import { AssistantLauncherButton } from "@/components/assistant/assistant-launcher-button"
import { Button } from "@/components/ui/button"
import { ApiError, apiBaseUrl } from "@/lib/remote-api"
import { readToken } from "@/lib/session"
import { useDelayedFlag } from "@/lib/use-delayed-flag"
import { AssistantHistorySkeleton } from "@/components/skeletons/page-skeletons"

type RequiredDocument = { title: string; purpose?: string }
type AttachItem = { title: string; vaultName?: string | null }

type ChatAction = {
  kind?: "offer_create" | "proposal_created" | "fill_interview"
  proposalId?: string
  documents?: RequiredDocument[]
  attach?: AttachItem[]
  status?: "asking" | "stopped" | "done"
  suggestions?: string[]
}

type ChatMessage = {
  id: string
  role: "user" | "assistant"
  content: string
  createdAt?: string
  metadata?: (ChatAction & { insertableContent?: string; operation?: string; target?: string }) | null
}

type ChatDocument = {
  id: string
  filename: string
  pageCount: number | null
  charCount: number
}

type ChatState = {
  configured: boolean
  provider: string | null
  model: string | null
  setupMessage: string | null
  messages: ChatMessage[]
  documents: ChatDocument[]
  sourceDocuments?: { id: string; filename: string; downloadStatus: string; hasExtractedText: boolean }[]
}

const TENDER_PROMPTS = [
  "Resume o objeto e o prazo deste concurso.",
  "Que documentos o anúncio pede?",
  "O alvará da empresa cobre este concurso?",
  "Há histórico de adjudicações desta entidade?",
]

const PROPOSAL_PROMPTS = [
  "Criar um resumo da proposta",
  "Gerar o documento de proposta",
  "Sugerir melhorias no texto",
  "Extrair os principais pontos",
  "Preencher com IA (perguntas)",
]

const CONTRACT_PROMPTS = [
  "Resume este contrato.",
  "Compara o preço adjudicado com o preço base.",
  "Que empresas participaram e ganharam?",
]

const SUGGESTIONS_HIDDEN_KEY = "portico.chatSuggestionsHidden"

function storedSuggestionsHidden() {
  try {
    return typeof window !== "undefined" && window.localStorage.getItem(SUGGESTIONS_HIDDEN_KEY) === "1"
  } catch {
    return false
  }
}

export function ContextChatDrawer({
  scope,
  id,
  canInsert,
  onInsert,
  layout = "overlay",
  onCollapse,
  documentId,
  onProposalUpdated,
  open: openProp,
  onOpenChange,
  fillRequest,
  documentTitle,
  documentHtml,
  checklist,
  onGenerateDocument,
  documents,
  onOpenDocument,
  onChecklist,
}: {
  scope: "tender" | "proposal" | "contract"
  id: string
  canInsert?: boolean
  onInsert?: (plan: { insertableContent: string; operation: string; target: string; choice: "replace" | "cursor" | "end" }) => void
  layout?: "overlay" | "docked"
  onCollapse?: () => void
  documentId?: string
  onProposalUpdated?: () => Promise<void> | void
  open?: boolean
  onOpenChange?: (open: boolean) => void
  fillRequest?: { documentId: string; nonce: number } | null
  documentTitle?: string
  documentHtml?: string
  checklist?: { label: string; done: boolean }[]
  onGenerateDocument?: () => Promise<void> | void
  documents?: { id: string; title: string }[]
  onOpenDocument?: (id: string) => void
  onChecklist?: (items: { id: string; label: string; done: boolean; custom: boolean }[]) => void
}) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(layout === "docked")
  const open = openProp ?? uncontrolledOpen
  function setOpen(next: boolean) {
    setUncontrolledOpen(next)
    onOpenChange?.(next)
  }
  const [fillDocumentId, setFillDocumentId] = useState(documentId)
  const [state, setState] = useState<ChatState | null>(null)
  const showHistorySkeleton = useDelayedFlag(!state)
  const [draft, setDraft] = useState("")
  const [pending, setPending] = useState(false)
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState<Record<string, boolean>>({})
  const [confirmFor, setConfirmFor] = useState<string | null>(null)
  const [needsChoice, setNeedsChoice] = useState(false)
  const [fillSuggestions, setFillSuggestions] = useState<string[]>([])
  const [saveAnswers, setSaveAnswers] = useState(true)
  const [error, setError] = useState("")
  const fileRef = useRef<HTMLInputElement>(null)
  const scrollerRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)
  const [optimistic, setOptimistic] = useState<{ id: string; content: string; createdAt: string; failed?: boolean }[]>([])
  const [thinking, setThinking] = useState<string | null>(null)
  const [tab, setTab] = useState<"chat" | "sugestoes">("chat")
  const [preview, setPreview] = useState<{ plan: InsertPlan; removed: string } | null>(null)
  const [suggestionsHidden, setSuggestionsHidden] = useState(storedSuggestionsHidden)
  const base = scope === "tender"
    ? `/api/v1/tenders/${encodeURIComponent(id)}/chat`
    : scope === "contract"
      ? `/api/v1/contracts/${encodeURIComponent(id)}/chat`
      : `/api/v1/proposals/${encodeURIComponent(id)}/chat`

  async function reload() {
    const next = await chatRequest<ChatState>(base)
    setState(next)
  }

  function rememberBottom() {
    const node = scrollerRef.current
    if (!node) return
    stickToBottom.current = node.scrollHeight - node.scrollTop - node.clientHeight < 56
  }

  function scrollToLatest(force = false) {
    if (!force && !stickToBottom.current) return
    const node = scrollerRef.current
    if (node) node.scrollTop = node.scrollHeight
  }

  function hideSuggestions() {
    setSuggestionsHidden(true)
    window.localStorage.setItem(SUGGESTIONS_HIDDEN_KEY, "1")
  }

  function showSuggestions() {
    setSuggestionsHidden(false)
    window.localStorage.setItem(SUGGESTIONS_HIDDEN_KEY, "0")
  }

  useEffect(() => {
    if (!open && layout !== "docked") return
    reload().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Não foi possível abrir o assistente."))
  }, [open, base, layout])

  useLayoutEffect(() => {
    if (!open || tab !== "chat") return
    stickToBottom.current = true
    scrollToLatest(true)
    const frame = window.requestAnimationFrame(() => {
      scrollToLatest(true)
      window.requestAnimationFrame(() => scrollToLatest(true))
    })
    return () => window.cancelAnimationFrame(frame)
  }, [open, tab])

  useLayoutEffect(() => {
    if (!open || tab !== "chat") return
    scrollToLatest()
    const frame = window.requestAnimationFrame(() => scrollToLatest())
    return () => window.cancelAnimationFrame(frame)
  }, [open, tab, state, state?.messages.length, optimistic.length, thinking])

  useEffect(() => {
    if (!open || tab !== "chat") return
    const node = scrollerRef.current
    if (!node) return
    const keepLatest = () => {
      if (stickToBottom.current) scrollToLatest()
    }
    const observer = new ResizeObserver(keepLatest)
    observer.observe(node)
    for (const child of Array.from(node.children)) observer.observe(child)
    const images = [...node.querySelectorAll("img")]
    for (const image of images) image.addEventListener("load", keepLatest)
    const timeout = window.setTimeout(keepLatest, 160)
    return () => {
      observer.disconnect()
      for (const image of images) image.removeEventListener("load", keepLatest)
      window.clearTimeout(timeout)
    }
  }, [open, tab, state?.messages.length, optimistic.length, thinking])

  function pushOptimistic(content: string) {
    const id = `local-${Date.now()}-${Math.random().toString(16).slice(2)}`
    stickToBottom.current = true
    setOptimistic((current) => [...current, { id, content, createdAt: new Date().toISOString() }])
    return id
  }

  async function fill(action: "start" | "answer" | "skip" | "stop" | "resume", answer?: string, targetId = fillDocumentId ?? documentId) {
    if (scope !== "proposal" || !targetId) return
    setFillDocumentId(targetId)
    setOpen(true)
    const localId = action === "answer" && answer ? pushOptimistic(answer) : null
    if (action === "answer") setDraft("")
    setPending(true)
    setThinking("A preencher o documento…")
    setError("")
    try {
      const result = await chatRequest<{ suggestions?: string[] }>(`/api/v1/proposals/${encodeURIComponent(id)}/fill-interview`, {
        method: "POST",
        body: JSON.stringify({ action, documentId: targetId, answer, saveToNotes: saveAnswers }),
      })
      setFillSuggestions(result.suggestions ?? [])
      setDraft("")
      await reload()
      setOptimistic((current) => current.filter((item) => item.id !== localId))
      await onProposalUpdated?.()
    } catch (caught) {
      if (localId) setOptimistic((current) => current.map((item) => item.id === localId ? { ...item, failed: true } : item))
      setError(caught instanceof Error ? caught.message : "Não foi possível continuar o preenchimento.")
    } finally {
      setPending(false)
      setThinking(null)
    }
  }

  useEffect(() => {
    if (!fillRequest?.documentId) return
    setOpen(true)
    void fill("start", undefined, fillRequest.documentId)
  }, [fillRequest?.nonce])

  async function generateActiveDocument() {
    if (scope !== "proposal" || pending) return
    setPending(true)
    setThinking("A gerar o documento…")
    setError("")
    try {
      await generateProposalAi(id, { mode: "section", sectionKey: documentId })
      await onGenerateDocument?.()
      await onProposalUpdated?.()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível gerar o documento.")
    } finally {
      setPending(false)
      setThinking(null)
    }
  }

  async function send(message: string) {
    const text = message.trim()
    if (!text || pending) return
    setPending(true)
    if (scope === "proposal" && /preencher com perguntas/i.test(text)) {
      setDraft("")
      await fill("start")
      setPending(false)
      return
    }
    const last = [...(state?.messages ?? [])].reverse().find((item) => item.role === "assistant")
    if (scope === "proposal" && last?.metadata?.kind === "fill_interview" && last.metadata.status === "asking") {
      await fill("answer", text)
      setPending(false)
      return
    }
    const localId = pushOptimistic(text)
    setDraft("")
    const creatingNow = /\b(cria|criar|create|gera|gerar)\b/i.test(text)
    setPending(true)
    setCreating(creatingNow)
    setThinking(creatingNow ? "A criar os documentos…" : "A pensar…")
    setError("")
    try {
      const selection = scope === "proposal" ? window.getSelection()?.toString().trim() ?? "" : ""
      await chatRequest(base, { method: "POST", body: JSON.stringify({
        message: text,
        documentId,
        documentTitle,
        documentHtml,
        selection,
      }) })
      await reload()
      setOptimistic((current) => current.filter((item) => item.id !== localId))
    } catch (caught) {
      setOptimistic((current) => current.map((item) => item.id === localId ? { ...item, failed: true } : item))
      setError(caught instanceof Error ? caught.message : "O assistente não respondeu.")
      await reload().catch(() => undefined)
    } finally {
      setPending(false)
      setCreating(false)
      setThinking(null)
    }
  }

  async function createProposal(documents: RequiredDocument[], mode?: "add" | "new") {
    if (scope === "proposal" || creating) return
    setCreating(true)
    setError("")
    try {
      const result = await chatRequest<{
        needsChoice?: boolean
        existingTitle?: string
        proposalId?: string
        documents?: RequiredDocument[]
      }>(`/api/v1/assistant/${scope}/${encodeURIComponent(id)}/create-proposal`, {
        method: "POST",
        body: JSON.stringify({
          mode,
          documents: documents.map((document) => ({ title: document.title, purpose: document.purpose ?? "" })),
        }),
      })
      if (result.needsChoice && !mode) {
        setNeedsChoice(true)
        setError(`Já existe a proposta «${result.existingTitle ?? ""}». Escolha adicionar os documentos em falta ou criar uma nova.`)
        return
      }
      setConfirmFor(null)
      setNeedsChoice(false)
      await reload()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível criar a proposta.")
    } finally {
      setCreating(false)
    }
  }

  async function uploadFiles(files: FileList | File[]) {
    for (const file of [...files]) {
      if (file.size > 15 * 1024 * 1024) {
        toast.error(`${file.name} excede 15 MB.`)
        continue
      }
      const dataBase64 = await fileToBase64(file)
      await chatRequest(`${base}/documents`, {
        method: "POST",
        body: JSON.stringify({ filename: file.name, mimeType: file.type || "application/octet-stream", dataBase64 }),
      })
    }
    await reload()
  }

  const prompts = scope === "tender" ? TENDER_PROMPTS : scope === "contract" ? CONTRACT_PROMPTS : PROPOSAL_PROMPTS

  const panel = (
          <aside
            className={layout === "docked" ? "flex h-full min-h-[70vh] w-full flex-col bg-white" : "flex h-full w-full max-w-md flex-col bg-card shadow-xl"}
            onClick={(event) => event.stopPropagation()}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              if (event.dataTransfer.files.length) {
                uploadFiles(event.dataTransfer.files).catch((caught: unknown) => {
                  toast.error(caught instanceof Error ? caught.message : "Não foi possível carregar o ficheiro.")
                })
              }
            }}
          >
            <header className="flex items-center justify-between gap-3 border-b border-[#e2e8f0] px-4 py-3">
              <h2 className="flex items-center gap-1.5 font-medium text-[#0f172a]">
                <Sparkles className="size-4 text-[#2563eb]" />
                Assistente IA
              </h2>
              <button type="button" className="grid size-8 place-items-center rounded-md text-[#64748b] hover:bg-[#f1f5f9]" onClick={() => { setOpen(false); onCollapse?.() }} aria-label="Fechar assistente">
                <X className="size-4" />
              </button>
            </header>
            <div className="flex gap-4 border-b border-[#e2e8f0] px-4">
              <button type="button" className={tab === "chat" ? "border-b-2 border-[#2563eb] py-2 text-sm font-medium text-[#2563eb]" : "py-2 text-sm text-[#64748b]"} onClick={() => setTab("chat")}>Chat</button>
              <button type="button" className={tab === "sugestoes" ? "border-b-2 border-[#2563eb] py-2 text-sm font-medium text-[#2563eb]" : "py-2 text-sm text-[#64748b]"} onClick={() => setTab("sugestoes")}>Sugestões</button>
              <button type="button" className="ml-auto py-2 text-xs text-[#64748b] underline" onClick={() => {
                chatRequest(base, { method: "DELETE" }).then(reload).catch((caught: unknown) => toast.error(caught instanceof Error ? caught.message : "Não foi possível limpar o histórico."))
              }}>Limpar</button>
            </div>

            <div
              ref={scrollerRef}
              onScroll={rememberBottom}
              className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-4 py-3"
            >
              {state && !state.configured ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                  {state.setupMessage || "Configure GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY ou OLLAMA_BASE_URL no .env da API."}
                </p>
              ) : null}

              {tab === "sugestoes" ? (
                <SuggestionList
                  scope={scope}
                  checklist={checklist ?? []}
                  documentTitle={documentTitle ?? "Documento"}
                  documentHtml={documentHtml ?? ""}
                  documents={documents ?? []}
                  proposalId={scope === "proposal" ? id : ""}
                  onAsk={(prompt) => { setTab("chat"); void send(prompt) }}
                  onFill={(documentId) => { setTab("chat"); void fill("start", undefined, documentId) }}
                  onOpen={(documentId) => onOpenDocument?.(documentId)}
                  onCreated={async (documentId) => {
                    await onProposalUpdated?.()
                    onOpenDocument?.(documentId)
                    await reload()
                    setTab("chat")
                    await fill("start", undefined, documentId)
                  }}
                  onChecklist={onChecklist}
                />
              ) : null}
              <section
                className="hidden"
                onDragOver={(event) => event.preventDefault()}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium">Documentos</p>
                  <Button type="button" size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
                    Carregar PDF ou texto
                  </Button>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {scope === "contract"
                    ? "Largue aqui um PDF do contrato ou um ficheiro TXT, MD ou CSV."
                    : "Largue aqui o caderno de encargos, o programa do concurso ou um ficheiro TXT, MD ou CSV."}
                </p>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".pdf,.txt,.md,.csv,application/pdf,text/plain,text/markdown,text/csv"
                  multiple
                  className="hidden"
                  onChange={(event) => {
                    if (event.target.files) {
                      uploadFiles(event.target.files).catch((caught: unknown) => {
                        toast.error(caught instanceof Error ? caught.message : "Não foi possível carregar o ficheiro.")
                      })
                    }
                    event.target.value = ""
                  }}
                />
                <ul className="mt-2 flex flex-col gap-1">
                  {(state?.documents ?? []).map((document) => (
                    <li key={document.id} className="flex items-center justify-between gap-2 rounded-md bg-muted px-2 py-1 text-xs">
                      <span className="min-w-0 truncate">
                        {document.filename}
                        {document.pageCount != null ? ` · ${document.pageCount} pág.` : ""}
                        {` · ${document.charCount} caracteres`}
                      </span>
                      <button
                        type="button"
                        className="underline"
                        onClick={() => {
                          chatRequest(`${base}/documents/${document.id}`, { method: "DELETE" })
                            .then(reload)
                            .catch((caught: unknown) => toast.error(caught instanceof Error ? caught.message : "Não foi possível remover."))
                        }}
                      >
                        Remover
                      </button>
                    </li>
                  ))}
                </ul>
              </section>

              {tab === "chat" && scope === "proposal" && (state?.messages ?? []).length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  <button type="button" className="rounded-full border px-2 py-1 text-xs" onClick={() => void fill("start")}>Preencher com perguntas</button>
                  <button type="button" className="rounded-full border px-2 py-1 text-xs" onClick={() => void fill("skip")}>Saltar</button>
                  <button type="button" className="rounded-full border px-2 py-1 text-xs" onClick={() => void fill("stop")}>Parar</button>
                  <button type="button" className="rounded-full border px-2 py-1 text-xs" onClick={() => void fill("resume")}>Retomar</button>
                  <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={saveAnswers} onChange={(event) => setSaveAnswers(event.target.checked)} /> Guardar respostas nas notas</label>
                  {fillSuggestions.map((suggestion) => (
                    <button key={suggestion} type="button" className="rounded-full bg-[#eff6ff] px-2 py-1 text-xs" onClick={() => void fill("answer", suggestion)}>{suggestion}</button>
                  ))}
                </div>
              ) : null}
              {tab === "chat" && !state && optimistic.length === 0 ? (showHistorySkeleton ? <AssistantHistorySkeleton /> : null) : null}
              {tab === "chat" && state && (state?.messages ?? []).length === 0 && optimistic.length === 0 ? (
                <div className="flex flex-col items-center px-2 py-2 text-center">
                  <RobotMark />
                  <h3 className="mt-3 text-base font-semibold text-[#0f172a]">Como posso ajudar?</h3>
                  <p className="mt-1 text-sm text-[#64748b]">
                    {scope === "proposal"
                      ? "Peça para criar, resumir, melhorar ou gerar conteúdos para a sua proposta."
                      : scope === "contract"
                        ? "Peça um resumo, uma comparação de preços ou os pontos principais deste contrato."
                        : "Peça um resumo, os documentos pedidos ou se o alvará cobre este concurso."}
                  </p>
                  <div className="mt-4 flex w-full flex-col items-start gap-2">
                    {prompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#eff6ff] px-3 py-1.5 text-left text-xs text-[#1d4ed8]"
                        onClick={() => {
                          if (prompt === "Gerar o documento de proposta") {
                            void generateActiveDocument()
                            return
                          }
                          if (prompt === "Preencher com IA (perguntas)") {
                            void fill("start")
                            return
                          }
                          void send(prompt)
                        }}
                      >
                        <Sparkles className="size-3.5" />
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              <ol className={tab === "chat" ? "flex flex-col gap-3" : "hidden"}>
                {(state?.messages ?? []).map((message) => (
                  <li key={message.id} className={message.role === "user" ? "flex flex-row-reverse gap-2" : "flex gap-2"}>
                    <span className={message.role === "user" ? "grid size-7 shrink-0 place-items-center rounded-full bg-[#2563eb] text-[11px] font-semibold text-white" : "grid size-7 shrink-0 place-items-center rounded-full bg-[#eff6ff] text-[#2563eb]"}>
                      {message.role === "user" ? "Eu" : <Bot className="size-4" />}
                    </span>
                    <div className={message.role === "user" ? "max-w-[85%] rounded-2xl bg-[#2563eb] px-3 py-2 text-sm text-white" : "max-w-[85%] rounded-2xl bg-[#f8fafc] px-3 py-2 text-sm text-[#0f172a]"}>
                      <MessageBody text={message.content} />
                      {message.role === "assistant" && message.metadata?.kind === "offer_create" && scope !== "proposal" ? (
                        <div className="mt-2 rounded-lg border border-[#dbeafe] bg-white p-2">
                          {confirmFor === message.id ? (
                            <div className="flex flex-col gap-1">
                              {(message.metadata.documents ?? []).map((document) => (
                                <label key={document.title} className="flex items-start gap-2 text-xs">
                                  <input
                                    type="checkbox"
                                    checked={selected[document.title] !== false}
                                    onChange={(event) => setSelected((current) => ({ ...current, [document.title]: event.target.checked }))}
                                  />
                                  <span>{document.title}</span>
                                </label>
                              ))}
                              <button
                                type="button"
                                className="mt-1 rounded-md bg-[#2563eb] px-2 py-1 text-xs text-white"
                                disabled={creating}
                                onClick={() => {
                                  const documents = (message.metadata?.documents ?? []).filter((document) => selected[document.title] !== false)
                                  void createProposal(documents)
                                }}
                              >
                                Criar proposta com estes documentos
                              </button>
                              {needsChoice ? (
                                <div className="mt-1 flex flex-wrap gap-1">
                                  <button type="button" className="rounded-md border px-2 py-1 text-xs" onClick={() => void createProposal((message.metadata?.documents ?? []).filter((document) => selected[document.title] !== false), "add")}>Adicionar à proposta existente</button>
                                  <button type="button" className="rounded-md border px-2 py-1 text-xs" onClick={() => void createProposal((message.metadata?.documents ?? []).filter((document) => selected[document.title] !== false), "new")}>Criar nova proposta</button>
                                </div>
                              ) : null}
                            </div>
                          ) : (
                            <button type="button" className="text-xs font-medium text-[#1d4ed8] underline" onClick={() => setConfirmFor(message.id)}>
                              Criar estes documentos
                            </button>
                          )}
                        </div>
                      ) : null}
                      {message.role === "assistant" && message.metadata?.kind === "proposal_created" && message.metadata.proposalId ? (
                        <a className="mt-2 inline-flex rounded-md bg-[#2563eb] px-2 py-1 text-xs text-white" href={`/propostas/ver/?id=${encodeURIComponent(message.metadata.proposalId)}`}>
                          Abrir proposta
                        </a>
                      ) : null}
                      {message.createdAt ? <p className={message.role === "user" ? "mt-1 text-[10px] text-white/70" : "mt-1 text-[10px] text-[#64748b]"}>{formatTime(message.createdAt)}</p> : null}
                      {message.role === "assistant" && canInsert && onInsert ? (
                        <button type="button" className="mt-2 text-xs underline" onClick={() => {
                          const plan = planFromMessage(message.content, message.metadata as { insertableContent?: string; operation?: string; target?: string } | null)
                          if (!plan.insertableContent) return
                          const previewResult = applyInsert(documentHtml ?? "", plan, "replace", window.getSelection()?.toString() ?? "")
                          setPreview({ plan, removed: previewResult.replaced || plan.target || "o bloco correspondente" })
                        }}>
                          Inserir na proposta
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
                {optimistic.map((message) => (
                  <li key={message.id} className="flex flex-row-reverse gap-2">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#2563eb] text-[11px] font-semibold text-white">Eu</span>
                    <div className="max-w-[85%] rounded-2xl bg-[#2563eb] px-3 py-2 text-sm text-white">
                      <MessageBody text={message.content} />
                      <p className="mt-1 text-[10px] text-white/70">{formatTime(message.createdAt)}</p>
                      {message.failed ? (
                        <div className="mt-1 text-xs text-white">
                          <p>Não foi enviada.</p>
                          <button type="button" className="underline" onClick={() => {
                            setOptimistic((current) => current.filter((item) => item.id !== message.id))
                            void send(message.content)
                          }}>Tentar novamente</button>
                        </div>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
              {tab === "chat" && thinking ? (
                <div className="flex gap-2" aria-live="polite">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#eff6ff] text-[#2563eb]"><Bot className="size-4" /></span>
                  <div className="rounded-2xl bg-[#f8fafc] px-3 py-2 text-sm text-[#0f172a]">
                    <span className="assistant-typing" aria-hidden="true"><i /><i /><i /></span>
                    <style>{`
                      .assistant-typing{display:inline-flex;align-items:center;gap:4px;height:14px;vertical-align:middle}
                      .assistant-typing i{display:inline-block;width:6px;height:6px;border-radius:999px;background:#2563eb;animation:assistant-bounce 1s infinite ease-in-out}
                      .assistant-typing i:nth-child(2){animation-delay:.15s}
                      .assistant-typing i:nth-child(3){animation-delay:.3s}
                      @keyframes assistant-bounce{0%,80%,100%{transform:translateY(0);opacity:.45}40%{transform:translateY(-4px);opacity:1}}
                      @media (prefers-reduced-motion:reduce){.assistant-typing i{animation:assistant-pulse 1.2s infinite ease-in-out}}
                      @keyframes assistant-pulse{0%,100%{opacity:.35}50%{opacity:1}}
                    `}</style>
                    <span className="ml-2 text-xs text-[#64748b]">{thinking}</span>
                  </div>
                </div>
              ) : null}
              {error && optimistic.every((item) => !item.failed) ? <p className="text-sm text-destructive">{error}</p> : null}
            </div>

            <form
              className="border-t border-[#e2e8f0] p-3"
              onSubmit={(event) => {
                event.preventDefault()
                void send(draft)
              }}
            >
              {(state?.documents ?? []).length > 0 || (state?.sourceDocuments ?? []).some((document) => document.downloadStatus === "downloaded" && document.hasExtractedText) ? (
                <ul className="mb-2 flex flex-wrap gap-1">
                  {(state?.sourceDocuments ?? []).filter((document) => document.downloadStatus === "downloaded" && document.hasExtractedText).map((document) => (
                    <li key={document.id} className="rounded-full bg-[#eff6ff] px-2 py-0.5 text-[11px] text-[#1d4ed8]">Fonte · {document.filename}</li>
                  ))}
                  {state?.documents.map((document) => (
                    <li key={document.id} className="rounded-full bg-[#f1f5f9] px-2 py-0.5 text-[11px]">{document.filename}</li>
                  ))}
                </ul>
              ) : null}
              {tab === "chat" && ((state?.messages ?? []).length > 0 || optimistic.length > 0) && !suggestionsHidden ? (
                <div className="mb-2 flex flex-wrap items-center gap-1">
                  {prompts.map((prompt) => (
                    <button key={prompt} type="button" className="rounded-full bg-[#eff6ff] px-2 py-1 text-[11px] text-[#1d4ed8]" onClick={() => {
                      if (prompt === "Gerar o documento de proposta") { void generateActiveDocument(); return }
                      if (prompt === "Preencher com IA (perguntas)") { void fill("start"); return }
                      void send(prompt)
                    }}>{prompt}</button>
                  ))}
                  <button
                    type="button"
                    className="grid size-6 place-items-center rounded-full text-[#64748b] hover:bg-[#f1f5f9]"
                    aria-label="Fechar sugestões"
                    onClick={hideSuggestions}
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ) : null}
              {preview && onInsert ? (
                <div className="mb-2 rounded-lg border border-[#dbeafe] bg-white p-2 text-xs">
                  <p className="font-medium">Pré-visualização</p>
                  <p className="mt-1 text-red-700 line-through">{preview.removed}</p>
                  <p className="mt-1 text-green-700">{preview.plan.insertableContent}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    <button type="button" className="rounded bg-[#2563eb] px-2 py-1 text-white" onClick={() => { onInsert({ ...preview.plan, choice: "replace" }); setPreview(null) }}>Substituir</button>
                    <button type="button" className="rounded border px-2 py-1" onClick={() => { onInsert({ ...preview.plan, choice: "cursor" }); setPreview(null) }}>Inserir no cursor</button>
                    <button type="button" className="rounded border px-2 py-1" onClick={() => { onInsert({ ...preview.plan, choice: "end" }); setPreview(null) }}>Adicionar no fim</button>
                    <button type="button" className="rounded border px-2 py-1" onClick={() => setPreview(null)}>Cancelar</button>
                  </div>
                </div>
              ) : null}
              <div className="flex items-center gap-2 rounded-xl border border-[#e2e8f0] px-2 py-1">
                <button type="button" className="grid size-9 place-items-center rounded-md text-[#64748b]" aria-label="Anexar ficheiro" onClick={() => fileRef.current?.click()}>
                  <Paperclip className="size-4" />
                </button>
                {suggestionsHidden && tab === "chat" && ((state?.messages ?? []).length > 0 || optimistic.length > 0) ? (
                  <button
                    type="button"
                    className="grid size-9 place-items-center rounded-md text-[#2563eb]"
                    aria-label="Mostrar sugestões"
                    title="Mostrar sugestões"
                    onClick={showSuggestions}
                  >
                    <Sparkles className="size-4" />
                  </button>
                ) : null}
                <input
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Escreva o seu pedido..."
                  className="h-10 min-w-0 flex-1 bg-transparent px-1 text-sm outline-none"
                />
                <button type="submit" disabled={pending || !draft.trim()} className="grid size-9 place-items-center rounded-md bg-[#2563eb] text-white disabled:opacity-50" aria-label="Enviar">
                  <Send className="size-4" />
                </button>
              </div>
              <p className="mt-2 text-center text-[11px] text-[#94a3b8]">✦ Powered by AI</p>
            </form>
          </aside>
  )

  if (layout === "docked") return panel

  return (
    <>
      <span className="hidden lg:inline-flex">
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          Assistente IA
        </Button>
      </span>
      {!open ? (
        <span className="lg:hidden">
          <AssistantLauncherButton onClick={() => setOpen(true)} />
        </span>
      ) : null}
      {open ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setOpen(false)}>
          {panel}
        </div>
      ) : null}
    </>
  )
}

function RobotMark() {
  return (
    <svg viewBox="0 0 96 96" className="size-20" aria-hidden="true">
      <circle cx="48" cy="50" r="34" fill="#eff6ff" />
      <rect x="24" y="30" width="48" height="40" rx="16" fill="#dbeafe" />
      <rect x="30" y="36" width="36" height="28" rx="12" fill="#2563eb" />
      <circle cx="40" cy="50" r="4" fill="#fff" />
      <circle cx="56" cy="50" r="4" fill="#fff" />
      <path d="M42 58h12" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      <path d="M48 30V20" stroke="#2563eb" strokeWidth="3" strokeLinecap="round" />
      <circle cx="48" cy="17" r="4" fill="#60a5fa" />
      <path d="M74 28l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" fill="#93c5fd" />
      <path d="M18 40l1.5 3 3 1.5-3 1.5-1.5 3-1.5-3-3-1.5 3-1.5z" fill="#bfdbfe" />
    </svg>
  )
}

function suggestionKind(label: string) {
  if (/certid|finan[cç]as|seguran[cç]a social|alvar[aá]|registo criminal/i.test(label)) return "attachment"
  if (/revis[aã]o|pre[cç]o e prazo/i.test(label)) return "review"
  return "document"
}

function matchTitle(label: string, documents: { id: string; title: string }[]) {
  const needle = label.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  return documents.find((document) => {
    const hay = document.title.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    return hay === needle || hay.includes(needle) || needle.includes(hay)
  }) ?? null
}

function SuggestionList({
  scope,
  checklist,
  documentTitle,
  documentHtml,
  documents,
  proposalId,
  onAsk,
  onFill,
  onOpen,
  onCreated,
  onChecklist,
}: {
  scope: "tender" | "proposal" | "contract"
  checklist: { label: string; done: boolean }[]
  documentTitle: string
  documentHtml: string
  documents: { id: string; title: string }[]
  proposalId: string
  onAsk: (prompt: string) => void
  onFill: (documentId?: string) => void
  onOpen: (documentId: string) => void
  onCreated: (documentId: string) => Promise<void>
  onChecklist?: (items: { id: string; label: string; done: boolean; custom: boolean }[]) => void
}) {
  const [busy, setBusy] = useState("")
  const [vault, setVault] = useState<{ name: string; expiresAt: string | null }[]>([])
  useEffect(() => {
    if (scope !== "proposal") return
    const token = readToken()
    fetch(`${apiBaseUrl()}/api/v1/vault/documents`, { headers: token ? { authorization: `Bearer ${token}` } : {} })
      .then((response) => response.json())
      .then((body: { data?: { name: string; expiresAt: string | null }[] }) => setVault(body.data ?? []))
      .catch(() => undefined)
  }, [scope])

  async function createDocument(label: string) {
    if (!proposalId || busy) return
    setBusy(label)
    try {
      const result = await chatRequest<{ created: boolean; documentId: string; checklist?: { id: string; label: string; done: boolean; custom: boolean }[] }>(
        `/api/v1/proposals/${encodeURIComponent(proposalId)}/suggestions/create`,
        { method: "POST", body: JSON.stringify({ label }) },
      )
      if (result.checklist) onChecklist?.(result.checklist)
      await onCreated(result.documentId)
    } finally {
      setBusy("")
    }
  }

  const placeholders = [...documentHtml.matchAll(/\[A PREENCHER:[^\]]*\]/gi)].map((match) => match[0])
  const items = checklist.length > 0 ? checklist : []
  return (
    <div className="flex flex-col gap-2">
      {scope === "proposal" ? (
        <button type="button" className="rounded-lg border border-[#dbeafe] bg-[#eff6ff] px-3 py-2 text-left text-sm text-[#1d4ed8]" onClick={() => onFill()}>
          Preencher {documentTitle} com perguntas
        </button>
      ) : null}
      {busy ? <p className="text-xs text-[#64748b]">A criar o documento…</p> : null}
      {items.map((item) => {
        const kind = suggestionKind(item.label)
        const existing = matchTitle(item.label, documents)
        const vaultHit = vault.find((document) => {
          const hay = document.name.toLowerCase()
          if (/finan|certid/.test(item.label.toLowerCase())) return /finan/.test(hay)
          if (/alvar/.test(item.label.toLowerCase())) return /alvar/.test(hay)
          return false
        })
        return (
          <div key={item.label} className="rounded-lg border border-[#e2e8f0] px-3 py-2">
            <p className="text-sm text-[#0f172a]">{item.done ? "✓ " : ""}{item.label}</p>
            {kind === "attachment" ? (
              <p className="mt-1 text-xs text-[#64748b]">
                {vaultHit ? `Cofre: ${vaultHit.name}${vaultHit.expiresAt ? ` · validade ${vaultHit.expiresAt}` : ""}` : "Sem documento correspondente no Cofre."}
              </p>
            ) : null}
            <div className="mt-1 flex flex-wrap gap-2">
              {kind === "document" && existing ? (
                <>
                  <button type="button" className="text-xs font-medium text-[#2563eb]" onClick={() => onOpen(existing.id)}>Abrir</button>
                  <button type="button" className="text-xs font-medium text-[#2563eb]" onClick={() => { onOpen(existing.id); onFill(existing.id) }}>Preencher com perguntas</button>
                </>
              ) : null}
              {kind === "document" && !existing ? (
                <button type="button" className="text-xs font-medium text-[#2563eb]" onClick={() => void createDocument(item.label)}>Criar documento</button>
              ) : null}
              {kind === "attachment" ? (
                <>
                  <a className="text-xs font-medium text-[#2563eb]" href="/softwarecompany/platform/cofre/">Anexar do Cofre</a>
                  <a className="text-xs font-medium text-[#2563eb]" href="/softwarecompany/platform/cofre/">Carregar no Cofre</a>
                </>
              ) : null}
              {kind === "review" ? (
                <button type="button" className="text-xs font-medium text-[#2563eb]" onClick={() => onAsk("Revê o preço e o prazo desta proposta face ao preço base e ao prazo de execução do concurso.")}>Pedir ajuda</button>
              ) : null}
              {kind === "document" && !existing ? (
                <button type="button" className="text-xs font-medium text-[#2563eb]" onClick={() => void createDocument(item.label)}>Pedir ajuda</button>
              ) : null}
            </div>
          </div>
        )
      })}
      {placeholders.map((item) => (
        <button key={item} type="button" className="rounded-lg border px-3 py-2 text-left text-xs" onClick={() => onAsk(`Ajuda-me a preencher ${item} em ${documentTitle}.`)}>{item}</button>
      ))}
    </div>
  )
}

function formatTime(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ""
  return date.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })
}

function MessageBody({ text }: { text: string }) {
  const lines = text.split("\n")
  return (
    <div className="space-y-1 whitespace-pre-wrap">
      {lines.map((line, index) => (
        <p key={`${index}-${line.slice(0, 12)}`}>{line.replace(/^[-*]\s+/, "• ")}</p>
      ))}
    </div>
  )
}

async function chatRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const method = (init.method ?? "GET").toUpperCase()
  let body = init.body
  if ((method === "POST" || method === "PUT" || method === "PATCH") && (body == null || body === "")) {
    body = "{}"
  }
  if (body) headers.set("content-type", "application/json")
  const token = readToken()
  if (token) headers.set("authorization", `Bearer ${token}`)
  const response = await fetch(`${apiBaseUrl()}${path}`, { ...init, body, headers })
  if (!response.ok) {
    let message = `API ${response.status}`
    try {
      const body = (await response.json()) as { message?: string }
      if (body.message) message = body.message
    } catch {
      // Keep the status text.
    }
    throw new ApiError(response.status, message)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result ?? "")
      resolve(result.includes(",") ? result.slice(result.indexOf(",") + 1) : result)
    }
    reader.onerror = () => reject(new Error("Não foi possível ler o ficheiro."))
    reader.readAsDataURL(file)
  })
}
