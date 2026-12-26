"use client"

import { useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { ApiError, apiBaseUrl } from "@/lib/remote-api"
import { readToken } from "@/lib/session"

type ChatMessage = {
  id: string
  role: "user" | "assistant"
  content: string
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

export function ContextChatDrawer({
  scope,
  id,
  canInsert,
  onInsert,
}: {
  scope: "tender" | "proposal"
  id: string
  canInsert?: boolean
  onInsert?: (text: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<ChatState | null>(null)
  const [draft, setDraft] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const fileRef = useRef<HTMLInputElement>(null)
  const base = scope === "tender" ? `/api/v1/tenders/${encodeURIComponent(id)}/chat` : `/api/v1/proposals/${encodeURIComponent(id)}/chat`

  async function reload() {
    const next = await chatRequest<ChatState>(base)
    setState(next)
  }

  useEffect(() => {
    if (!open) return
    reload().catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Não foi possível abrir o assistente."))
  }, [open, base])

  async function send(message: string) {
    const text = message.trim()
    if (!text || pending) return
    setPending(true)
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

  const prompts = scope === "tender" ? TENDER_PROMPTS : PROPOSAL_PROMPTS

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        Assistente IA
      </Button>
      {open ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setOpen(false)}>
          <aside
            className="flex h-full w-full max-w-md flex-col bg-card shadow-xl"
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
            <header className="flex items-start justify-between gap-3 border-b px-4 py-3">
              <div>
                <h2 className="font-medium">Assistente IA</h2>
                {state?.configured ? (
                  <p className="mt-1 text-xs text-muted-foreground">{state.provider} · {state.model}</p>
                ) : (
                  <p className="mt-1 text-xs text-muted-foreground">Sem modelo configurado</p>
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
                <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Fechar</Button>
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
                <p className="mt-1 text-xs text-muted-foreground">Largue aqui o caderno de encargos, o programa do concurso ou um ficheiro TXT, MD ou CSV.</p>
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

              <ol className="flex flex-col gap-2">
                {(state?.messages ?? []).map((message) => (
                  <li key={message.id} className={message.role === "user" ? "ml-6 rounded-lg bg-[#185abd] px-3 py-2 text-sm text-white" : "mr-4 rounded-lg bg-muted px-3 py-2 text-sm"}>
                    <p className="whitespace-pre-wrap">{message.content}</p>
                    {message.role === "assistant" && canInsert && onInsert ? (
                      <button type="button" className="mt-2 text-xs underline" onClick={() => onInsert(message.content)}>
                        Inserir na proposta
                      </button>
                    ) : null}
                  </li>
                ))}
              </ol>
              {pending ? <p className="text-sm text-muted-foreground">A consultar o modelo…</p> : null}
              {error ? <p className="text-sm text-destructive">{error}</p> : null}
            </div>

            <form
              className="flex gap-2 border-t p-3"
              onSubmit={(event) => {
                event.preventDefault()
                void send(draft)
              }}
            >
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                placeholder="Pergunte sobre este concurso ou proposta"
                className="min-h-16 flex-1 rounded-md border bg-background px-2 py-1 text-sm"
              />
              <Button type="submit" disabled={pending || !draft.trim()}>Enviar</Button>
            </form>
          </aside>
        </div>
      ) : null}
    </>
  )
}

async function chatRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set("content-type", "application/json")
  const token = readToken()
  if (token) headers.set("authorization", `Bearer ${token}`)
  const response = await fetch(`${apiBaseUrl()}${path}`, { ...init, headers })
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
