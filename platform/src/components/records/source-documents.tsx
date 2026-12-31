"use client"

import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { apiBaseUrl } from "@/lib/remote-api"
import { readToken } from "@/lib/session"

export type SourceDocument = {
  id: string
  filename: string
  mimeType: string
  docKind: string
  sourceUrl: string
  fileSize: number | null
  pageCount: number | null
  downloadStatus: string
  downloadError: string | null
  hasExtractedText: boolean
  downloadedAt: string | null
}

const KIND_LABEL: Record<string, string> = {
  contrato: "Contrato",
  anuncio: "Anúncio",
  pecas_procedimento: "Peças do procedimento",
  documento: "Documento",
}

function statusLabel(document: SourceDocument) {
  if (document.downloadStatus === "requires_login") return "Requer conta"
  if (document.downloadStatus === "external_platform") return "Na plataforma"
  if (document.downloadStatus === "downloaded" && document.hasExtractedText) return "Disponível · IA ativa"
  if (document.downloadStatus === "downloaded") return "Disponível"
  if (document.downloadStatus === "failed") return "Erro ao transferir"
  return "Por transferir"
}

function statusClass(document: SourceDocument) {
  if (document.downloadStatus === "downloaded") return "bg-[#dcfce7] text-[#15803d]"
  if (document.downloadStatus === "failed") return "bg-amber-50 text-amber-800"
  if (document.downloadStatus === "requires_login" || document.downloadStatus === "external_platform") return "bg-slate-100 text-slate-700"
  return "bg-slate-100 text-slate-600"
}

function platformOpenLabel(document: SourceDocument) {
  if (document.downloadStatus === "requires_login" && /vortal/i.test(document.sourceUrl)) return "Abrir na Vortal"
  return "Abrir"
}

function typeLabel(document: SourceDocument) {
  const ext = document.filename.includes(".") ? document.filename.slice(document.filename.lastIndexOf(".") + 1).toUpperCase() : ""
  if (ext) return ext
  if (document.mimeType.includes("pdf")) return "PDF"
  if (document.mimeType.includes("zip")) return "ZIP"
  return "Ficheiro"
}

function sizeLabel(bytes: number | null) {
  if (bytes == null) return ""
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function readSourceDocuments(value: unknown): SourceDocument[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is SourceDocument => Boolean(item && typeof item === "object" && "id" in item && "filename" in item))
}

export function SourceDocumentsPanel({
  scope,
  id,
  documents,
  onChange,
}: {
  scope: "tender" | "contract"
  id: string
  documents: SourceDocument[]
  onChange: (documents: SourceDocument[]) => void
}) {
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState("")

  async function sync() {
    setPending(true)
    try {
      const token = readToken()
      const path = scope === "tender"
        ? `/api/v1/tenders/${encodeURIComponent(id)}/source-documents/sync`
        : `/api/v1/contracts/${encodeURIComponent(id)}/source-documents/sync`
      const response = await fetch(`${apiBaseUrl()}${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({}),
      })
      const body = await response.json() as { sourceDocuments?: SourceDocument[]; message?: string | null; error?: string }
      if (!response.ok) throw new Error(body.message || "Não foi possível extrair os documentos da fonte.")
      onChange(body.sourceDocuments ?? [])
      setMessage(body.message || "")
      if (!body.message) toast.success("Documentos da fonte atualizados.")
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "Não foi possível extrair os documentos da fonte.")
    } finally {
      setPending(false)
    }
  }

  async function openDocument(document: SourceDocument, download: boolean) {
    try {
      const token = readToken()
      const response = await fetch(`${apiBaseUrl()}/api/v1/source-documents/${encodeURIComponent(document.id)}/download`, {
        headers: token ? { authorization: `Bearer ${token}` } : undefined,
      })
      if (!response.ok) throw new Error("Não foi possível abrir o documento.")
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      if (download) {
        const link = window.document.createElement("a")
        link.href = url
        link.download = document.filename
        link.click()
      } else {
        window.open(url, "_blank", "noopener,noreferrer")
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "Não foi possível abrir o documento.")
    }
  }

  return (
    <div className="mt-3 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-[#0f172a]">Documentos da fonte</p>
        <Button type="button" variant="outline" className="rounded-full" disabled={pending} onClick={() => void sync()}>
          {pending ? "A extrair…" : "Extrair documentos da fonte"}
        </Button>
      </div>
      {message ? <p className="text-sm text-amber-800">{message}</p> : null}
      {pending ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          <span className="sr-only">A carregar…</span>
          <div className="skeleton-block h-14 w-full rounded-xl" />
          <div className="skeleton-block h-14 w-full rounded-xl" />
        </div>
      ) : documents.length === 0 ? (
        <p className="text-sm text-[#64748b]">Ainda não há documentos transferidos. Extraia-os da fonte para os ler e usá-los no assistente.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {documents.map((document) => (
            <li key={document.id} className="rounded-xl border border-[#e2e8f0] px-3 py-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#0f172a]">{document.filename}</p>
                  <p className="text-xs text-[#64748b]">
                    {KIND_LABEL[document.docKind] ?? document.docKind}
                    {` · ${typeLabel(document)}`}
                    {document.pageCount != null ? ` · ${document.pageCount} pág.` : ""}
                    {document.fileSize != null ? ` · ${sizeLabel(document.fileSize)}` : ""}
                  </p>
                  {document.downloadStatus === "failed" && document.downloadError ? <p className="mt-1 text-xs text-amber-700">{document.downloadError}</p> : null}
                  {document.downloadStatus === "requires_login" || document.downloadStatus === "external_platform" ? (
                    <p className="mt-1 text-xs text-[#475569]">{document.downloadError}</p>
                  ) : null}
                </div>
                <span className={`rounded-full px-2 py-0.5 text-xs ${statusClass(document)}`}>
                  {statusLabel(document)}
                </span>
              </div>
              {document.downloadStatus === "downloaded" && document.fileSize != null ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => void openDocument(document, false)}>Abrir</Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => void openDocument(document, true)}>Transferir</Button>
                </div>
              ) : null}
              {document.downloadStatus === "requires_login" || document.downloadStatus === "external_platform" ? (
                <div className="mt-2">
                  <a href={document.sourceUrl} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center rounded-md border border-[#e2e8f0] px-3 text-sm text-[#0f172a]">
                    {platformOpenLabel(document)}
                  </a>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
