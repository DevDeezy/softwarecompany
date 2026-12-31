"use client"

import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Bot, Paperclip, Send, Sparkles } from "lucide-react"
import { AssistantLauncherButton } from "@/components/assistant/assistant-launcher-button"
import { Button } from "@/components/ui/button"
import { ApiError, apiBaseUrl } from "@/lib/remote-api"
import { readToken } from "@/lib/session"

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
  metadata?: ChatAction | null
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
  "O que falta na lista de verificação?",
  "As certidões anexadas estão válidas?",
  "Resume a proposta atual face ao concurso.",
  "Que riscos vês no texto da proposta?",
]

const CONTRACT_PROMPTS = [
  "Resume este contrato.",
  "Compara o preço adjudicado com o preço base.",
  "Que empresas participaram e ganharam?",
]

export function ContextChatDrawer({
  scope,
  id,
  canInsert,
  onInsert,
  layout = "overlay",
  onCollapse,
  documentId,
  onProposalUpdated,
}: {
  scope: "tender" | "proposal" | "contract"
  id: string
  canInsert?: boolean
  onInsert?: (text: string) => void
  layout?: "overlay" | "docked"
  onCollapse?: () => void
  documentId?: string
  onProposalUpdated?: () => Promise<void> | void
}) {
  const [open, setOpen] = useState(layout === "docked")
  const [state, setState] = useState<ChatState | null>(null)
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
  const base = scope === "tender"
    ? `/api/v1/tenders/${encodeURIComponent(id)}/chat`
    : scope === "contract"
      ? `/api/v1/contracts/${encodeURIComponent(id)}/chat`
      : `/api/v1/proposals/${encodeURIComponent(id)}/chat`

  async function reload() {
    const next = await chatRequest<ChatState>(base)
    setState(next)
  }

  useEffect(() => {
    if (!open && layout !== "docked") return
    reload().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Não foi possível abrir o assistente."))
  }, [open, base, layout])

  async function fill(action: "start" | "answer" | "skip" | "stop" | "resume", answer?: string) {
    if (scope !== "proposal" || !documentId) return
    setPending(true)
    setError("")
    try {
      const result = await chatRequest<{ suggestions?: string[] }>(`/api/v1/proposals/${encodeURIComponent(id)}/fill-interview`, {
        method: "POST",
        body: JSON.stringify({ action, documentId, answer, saveToNotes: saveAnswers }),
      })
      setFillSuggestions(result.suggestions ?? [])
      setDraft("")
      await reload()
      await onProposalUpdated?.()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível continuar o preenchimento.")
    } finally {
      setPending(false)
    }
  }

  useEffect(() => {
    function onFill(event: Event) {
      const detail = (event as CustomEvent<{ documentId?: string }>).detail
      if (scope === "proposal" && detail?.documentId) void fill("start")
    }
    window.addEventListener("portico-fill-document", onFill)
    return () => window.removeEventListener("portico-fill-document", onFill)
  })

  async function send(message: string) {
    const text = message.trim()
    if (!text || pending) return
    if (scope === "proposal" && /preencher com perguntas/i.test(text)) {
      await fill("start")
      return
    }
    const last = [...(state?.messages ?? [])].reverse().find((item) => item.role === "assistant")
    if (scope === "proposal" && last?.metadata?.kind === "fill_interview" && last.metadata.status === "asking") {
      await fill("answer", text)
      return
    }
    setPending(true)
    setCreating(/\b(cria|criar|create|gera|gerar)\b/i.test(text))
    setError("")
    try {
      await chatRequest(base, { method: "POST", body: JSON.stringify({ message: text }) })
      setDraft("")
      await reload()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "O assistente não respondeu.")
      await reload().catch(() => undefined)
    } finally {
      setPending(false)
      setCreating(false)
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
            <header className="flex items-start justify-between gap-3 border-b border-[#e2e8f0] px-4 py-3">
              <div>
                <h2 className="flex items-center gap-1.5 font-medium text-[#0f172a]">
                  <Sparkles className="size-4 text-[#2563eb]" />
                  Assistente IA
                </h2>
                {state?.configured ? (
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-[#15803d]"><span className="size-1.5 rounded-full bg-[#15803d]" /> Online · {state.provider} · {state.model}</p>
                ) : (
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-amber-700"><span className="size-1.5 rounded-full bg-amber-500" /> Sem modelo configurado</p>
                )}
              </div>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    chatRequest(base, { method: "DELETE" })
                      .then(reload)
                      .catch((caught: unknown) => toast.error(caught instanceof Error ? caught.message : "Não foi possível limpar o histórico."))
                  }}
                >
                  Limpar
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => { setOpen(false); onCollapse?.() }} aria-label="Fechar assistente">—</Button>
              </div>
            </header>

            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-4 py-3">
              {state && !state.configured ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                  {state.setupMessage || "Configure GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY ou OLLAMA_BASE_URL no .env da API."}
                </p>
              ) : null}

              <section
                className="rounded-lg border border-dashed px-3 py-3"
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

              {scope === "proposal" ? (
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
              <div className="flex flex-wrap gap-1">
                {prompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="rounded-full border px-2 py-1 text-left text-xs hover:bg-muted"
                    onClick={() => send(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>

              {(state?.messages ?? []).length === 0 ? (
                <div className="flex gap-2">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#eff6ff] text-[#2563eb]"><Bot className="size-4" /></span>
                  <p className="rounded-2xl bg-[#eff6ff] px-3 py-2 text-sm text-[#0f172a]">
                    Olá. Posso resumir {scope === "tender" ? "este concurso" : scope === "contract" ? "este contrato" : "esta proposta"}, cruzar os documentos com os dados da empresa e assinalar o que falta confirmar.
                  </p>
                </div>
              ) : null}
              <ol className="flex flex-col gap-3">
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
                        <button type="button" className="mt-2 text-xs underline" onClick={() => onInsert(message.content)}>
                          Inserir na proposta
                        </button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
              {pending || creating ? <p className="text-sm text-muted-foreground">{creating ? "A criar os documentos…" : "A consultar o modelo…"}</p> : null}
              {error ? <p className="text-sm text-destructive">{error}</p> : null}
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
              <div className="flex items-center gap-2">
                <button type="button" className="grid size-9 place-items-center rounded-full border border-[#e2e8f0]" aria-label="Anexar ficheiro" onClick={() => fileRef.current?.click()}>
                  <Paperclip className="size-4" />
                </button>
                <input
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder="Faça a sua pergunta..."
                  className="h-10 min-w-0 flex-1 rounded-full border border-[#e2e8f0] px-3 text-sm outline-none focus:border-[#2563eb]"
                />
                <button type="submit" disabled={pending || !draft.trim()} className="grid size-9 place-items-center rounded-full bg-[#2563eb] text-white disabled:opacity-50" aria-label="Enviar">
                  <Send className="size-4" />
                </button>
              </div>
              <p className="mt-2 text-[11px] text-[#64748b]">
                {scope === "tender"
                  ? "Pergunte sobre este concurso, peça análises, ou compare com outros."
                  : scope === "contract"
                    ? "Pergunte sobre este contrato, o preço adjudicado, ou as empresas envolvidas."
                    : "Pergunte sobre esta proposta, peça análises, ou compare com o concurso."}
              </p>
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
