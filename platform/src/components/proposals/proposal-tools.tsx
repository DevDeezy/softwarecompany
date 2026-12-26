"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { StatusPill } from "@/components/common"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { PROPOSAL_STATUS_LABEL } from "@/lib/labels"
import {
  ApiError,
  attachVaultDocument,
  createProposalTemplate,
  deleteProposalTemplate,
  detachVaultDocument,
  downloadVaultDocument,
  fetchProposal,
  fetchProposals,
  fetchProposalTemplates,
  fetchVaultDocuments,
  saveProposalChecklist,
  type ProposalTemplate,
  type VaultDocumentRow,
} from "@/lib/remote-api"
import type { ProposalStatus } from "@/lib/types"

type ChecklistItem = { id: string; label: string; done: boolean; custom: boolean }
type Attachment = { id: string; name: string; typeLabel: string; validityLabel: string; expiresAt: string | null }

export function ProposalTools({
  proposalId,
  canEdit,
  activeId,
  activeTitle,
  sections,
  checklist,
  attachments,
  onChecklist,
  onAttachments,
  onApplySections,
}: {
  proposalId: string
  canEdit: boolean
  activeId: string
  activeTitle: string
  sections: Record<string, string>
  checklist: ChecklistItem[]
  attachments: Attachment[]
  onChecklist: (items: ChecklistItem[]) => void
  onAttachments: (items: Attachment[]) => void
  onApplySections: (sections: Record<string, string>, note: string) => void
}) {
  const [vault, setVault] = useState<VaultDocumentRow[]>([])
  const [templates, setTemplates] = useState<ProposalTemplate[]>([])
  const [past, setPast] = useState<{ id: string; title: string; status: string }[]>([])
  const [vaultOpen, setVaultOpen] = useState(false)
  const [templateName, setTemplateName] = useState("")
  const [importId, setImportId] = useState("")
  const [customItem, setCustomItem] = useState("")
  const done = checklist.filter((item) => item.done).length

  function reloadSide() {
    return Promise.all([fetchVaultDocuments(), fetchProposalTemplates(), fetchProposals()]).then(([docs, models, proposals]) => {
      setVault(docs.data)
      setTemplates(models.data)
      setPast(proposals.data.filter((item) => item.id !== proposalId))
    })
  }

  useEffect(() => {
    reloadSide().catch(() => undefined)
  }, [proposalId])

  async function refreshProposal() {
    const body = await fetchProposal(proposalId)
    onAttachments(body.proposal.attachments ?? [])
    onChecklist(body.proposal.checklist ?? [])
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl border bg-card p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-medium">Anexos do Cofre</h2>
          {canEdit ? (
            <Button id="anexar-cofre" type="button" size="sm" variant="outline" onClick={() => setVaultOpen((open) => !open)}>
              Anexar do Cofre
            </Button>
          ) : null}
        </div>
        {vaultOpen ? (
          <ul className="mt-2 flex max-h-40 flex-col gap-1 overflow-auto">
            {vault.length === 0 ? <li className="text-xs text-muted-foreground">O cofre ainda não tem documentos.</li> : null}
            {vault.map((document) => (
              <li key={document.id}>
                <button
                  type="button"
                  className="w-full rounded-md px-2 py-1 text-left text-xs hover:bg-muted"
                  onClick={() => {
                    attachVaultDocument(proposalId, document.id)
                      .then(refreshProposal)
                      .then(() => toast.success("Documento anexado."))
                      .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível anexar."))
                  }}
                >
                  {document.name} · {document.validityLabel}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <ul className="mt-2 flex flex-col gap-2">
          {attachments.length === 0 ? <li className="text-xs text-muted-foreground">Nenhum anexo do cofre.</li> : null}
          {attachments.map((document) => (
            <li key={document.id} className="rounded-md border px-2 py-1.5">
              <p className="text-xs font-medium">{document.name}</p>
              <p className="text-[11px] text-muted-foreground">{document.typeLabel}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <StatusPill tone={document.validityLabel === "Expirado" ? "danger" : document.validityLabel === "Válido" ? "success" : "warning"}>
                  {document.validityLabel}
                </StatusPill>
                <button type="button" className="text-xs underline" onClick={() => downloadVaultDocument(document.id, `${document.name}.txt`).catch(() => toast.error("Não foi possível descarregar."))}>
                  Descarregar
                </button>
                {canEdit ? (
                  <button
                    type="button"
                    className="text-xs underline"
                    onClick={() => {
                      detachVaultDocument(proposalId, document.id)
                        .then(refreshProposal)
                        .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível remover."))
                    }}
                  >
                    Remover
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-xl border bg-card p-3">
        <h2 className="text-sm font-medium">Modelos</h2>
        {canEdit ? (
          <form
            className="mt-2 flex flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              const name = templateName.trim()
              if (name.length < 2) return
              createProposalTemplate({
                name,
                kind: "proposal",
                sections,
              })
                .then(() => {
                  setTemplateName("")
                  return reloadSide()
                })
                .then(() => toast.success("Modelo guardado."))
                .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar o modelo."))
            }}
          >
            <Input value={templateName} onChange={(event) => setTemplateName(event.target.value)} placeholder="Nome do modelo" className="h-8" />
            <div className="flex flex-wrap gap-1">
              <Button type="submit" size="sm" variant="outline">Guardar como modelo</Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const name = templateName.trim() || `${activeTitle} modelo`
                  createProposalTemplate({ name, kind: "section", sections: { [activeId]: sections[activeId] ?? "<p></p>" } })
                    .then(() => reloadSide())
                    .then(() => toast.success("Documento guardado como modelo."))
                    .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar o modelo."))
                }}
              >
                Guardar documento atual
              </Button>
            </div>
          </form>
        ) : null}
        <ul className="mt-2 flex flex-col gap-1">
          {templates.map((template) => (
            <li key={template.id} className="flex items-center justify-between gap-2 text-xs">
              <span className="min-w-0 truncate">{template.name}</span>
              {canEdit ? (
                <span className="flex gap-1">
                  <button
                    type="button"
                    className="underline"
                    onClick={() => {
                      if (template.kind === "section") {
                        const html = Object.values(template.sections)[0] ?? "<p></p>"
                        onApplySections({ ...sections, [activeId]: html }, `Modelo ${template.name} aplicado.`)
                      } else {
                        onApplySections({ ...sections, ...template.sections }, `Modelo ${template.name} aplicado.`)
                      }
                    }}
                  >
                    Aplicar modelo
                  </button>
                  <button type="button" className="underline" onClick={() => deleteProposalTemplate(template.id).then(reloadSide)}>
                    Apagar
                  </button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        {canEdit ? (
          <div className="mt-3 flex flex-col gap-2">
            <label className="text-xs text-muted-foreground" htmlFor="import-proposal">Importar de outra proposta</label>
            <select id="import-proposal" className="h-8 rounded-md border bg-card px-2 text-xs" value={importId} onChange={(event) => setImportId(event.target.value)}>
              <option value="">Escolher proposta</option>
              {past.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title} · {PROPOSAL_STATUS_LABEL[item.status as ProposalStatus] ?? item.status}
                </option>
              ))}
            </select>
            <div className="flex flex-wrap gap-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!importId}
                onClick={() => {
                  fetchProposal(importId).then((body) => {
                    const latest = body.proposal.versions.at(-1)
                    const html = latest?.sections[activeId]
                    if (!html) {
                      toast.error("Essa proposta não tem este documento.")
                      return
                    }
                    onApplySections({ ...sections, [activeId]: html }, "Documento importado de outra proposta.")
                  })
                }}
              >
                Importar documento
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!importId}
                onClick={() => {
                  fetchProposal(importId).then((body) => {
                    const latest = body.proposal.versions.at(-1)
                    if (!latest) return
                    const next = { ...sections }
                    for (const [key, html] of Object.entries(latest.sections)) {
                      if (key === "__documents" || key in next) next[key] = html
                    }
                    onApplySections(next, "Secções importadas de outra proposta.")
                  })
                }}
              >
                Importar secções correspondentes
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="rounded-xl border bg-card p-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-medium">Lista de verificação</h2>
          <span className="text-xs text-muted-foreground">{done}/{checklist.length} concluídos</span>
        </div>
        <ul className="mt-2 flex flex-col gap-1">
          {checklist.map((item) => (
            <li key={item.id}>
              <label className="flex items-start gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={item.done}
                  disabled={!canEdit}
                  onChange={(event) => {
                    const next = checklist.map((row) => (row.id === item.id ? { ...row, done: event.target.checked } : row))
                    onChecklist(next)
                    saveProposalChecklist(proposalId, next).catch((caught: unknown) => {
                      toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar a lista.")
                    })
                  }}
                />
                <span>{item.label}</span>
              </label>
            </li>
          ))}
        </ul>
        {canEdit ? (
          <form
            className="mt-2 flex gap-1"
            onSubmit={(event) => {
              event.preventDefault()
              const label = customItem.trim()
              if (label.length < 2) return
              const next = [...checklist, { id: `custom-${crypto.randomUUID()}`, label, done: false, custom: true }]
              onChecklist(next)
              setCustomItem("")
              saveProposalChecklist(proposalId, next).catch((caught: unknown) => {
                toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar a lista.")
              })
            }}
          >
            <Input value={customItem} onChange={(event) => setCustomItem(event.target.value)} placeholder="Novo item" className="h-8" />
            <Button type="submit" size="sm" variant="outline">Adicionar</Button>
          </form>
        ) : null}
      </section>
    </div>
  )
}
