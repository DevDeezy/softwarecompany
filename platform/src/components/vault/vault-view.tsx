"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { PageHeader, StatusPill, UpgradeNote } from "@/components/common"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { formatDateShort } from "@/lib/format"
import { DOC_TONE_LABEL, toneForDoc } from "@/lib/labels"
import { withBasePath } from "@/lib/base-path"
import { documentTone, sharePath } from "@/lib/queries"
import {
  ApiError,
  createShareLink,
  createSubcontractor,
  createVaultDocument,
  deleteVaultDocument,
  downloadVaultDocument,
  fetchSubcontractors,
  fetchVaultDocuments,
  isRemoteEnabled,
  requestSubcontractorDocuments,
  type SubcontractorRow,
  type VaultDocumentRow,
} from "@/lib/remote-api"
import { useWorkspace } from "@/lib/workspace"
import type { DocTone } from "@/lib/types"
import { useDelayedFlag } from "@/lib/use-delayed-flag"
import { VaultSkeleton } from "@/components/skeletons/page-skeletons"
import Link from "next/link"

const FILTERS: { id: "todos" | DocTone; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "valido", label: "Válidos" },
  { id: "a-expirar", label: "A expirar" },
  { id: "expirado", label: "Expirados" },
]

const TYPE_OPTIONS = [
  { value: "financas", label: "Certidão Finanças" },
  { value: "seguranca-social", label: "Segurança Social" },
  { value: "registo-criminal", label: "Registo Criminal" },
  { value: "alvara-impic", label: "Alvará IMPIC" },
  { value: "seguro", label: "Seguro" },
  { value: "outro", label: "Outro" },
]

export function VaultView() {
  const { can, user } = useWorkspace()
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("todos")
  const [shareOpen, setShareOpen] = useState(false)
  const [token, setToken] = useState("")
  const [documents, setDocuments] = useState<VaultDocumentRow[]>([])
  const [subs, setSubs] = useState<SubcontractorRow[]>([])
  const [name, setName] = useState("")
  const [group, setGroup] = useState("outro")
  const [expiresAt, setExpiresAt] = useState("")
  const [subName, setSubName] = useState("")
  const [loaded, setLoaded] = useState(!isRemoteEnabled())
  const showSkeleton = useDelayedFlag(!loaded)

  function reload() {
    return Promise.all([fetchVaultDocuments(), fetchSubcontractors()]).then(([docs, people]) => {
      setDocuments(docs.data)
      setSubs(people.data)
    })
  }

  useEffect(() => {
    if (!isRemoteEnabled()) return
    reload().catch(() => {
      setDocuments([])
      setSubs([])
    }).finally(() => setLoaded(true))
  }, [])

  if (!loaded) return showSkeleton ? <VaultSkeleton /> : null

  const rows = documents.map((document) => ({
    document,
    tone: documentTone({
      expiresAt: document.expiresAt,
      indefinite: document.indefinite,
    }),
  }))
  const visible = rows.filter((item) => filter === "todos" || item.tone === filter)
  const counts = {
    valido: rows.filter((item) => item.tone === "valido").length,
    "a-expirar": rows.filter((item) => item.tone === "a-expirar").length,
    expirado: rows.filter((item) => item.tone === "expirado").length,
  }

  async function copyLink() {
    if (!token) return
    const url = `${window.location.origin}${withBasePath(sharePath(token))}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success("Ligação copiada.")
    } catch {
      toast.error("Não foi possível copiar. Selecione o endereço e copie-o.")
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow={user?.email ?? "Conta"}
        title="Cofre de conformidade"
        description="Documentos gravados nesta conta. As validades são calculadas com a data de hoje."
        actions={
          <Button
            onClick={() => {
              setShareOpen(true)
              if (!can("partilha")) return
              createShareLink()
                .then((body) => setToken(body.token))
                .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível criar a ligação."))
            }}
          >
            Partilhar dossiê
          </Button>
        }
      />

      <section className="grid gap-3 sm:grid-cols-3">
        <Count label="Válidos" value={counts.valido} />
        <Count label="A expirar em 30 dias" value={counts["a-expirar"]} />
        <Count label="Expirados" value={counts.expirado} />
      </section>
      {counts["a-expirar"] + counts.expirado > 0 ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {counts.expirado > 0 ? `${counts.expirado} documento${counts.expirado === 1 ? "" : "s"} expirado${counts.expirado === 1 ? "" : "s"}. ` : ""}
          {counts["a-expirar"] > 0 ? `${counts["a-expirar"]} a expirar em breve.` : ""}
          {" "}O alerta fica na caixa de Alertas enquanto a validade não for atualizada.
        </p>
      ) : null}

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          createVaultDocument({ name, docType: group, expiresAt: expiresAt || undefined, indefinite: !expiresAt })
            .then(() => {
              setName("")
              setExpiresAt("")
              return reload()
            })
            .then(() => toast.success("Documento guardado."))
            .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar."))
        }}
      >
        <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Nome do documento" required className="h-9 max-w-xs" />
        <select value={group} onChange={(event) => setGroup(event.target.value)} className="h-9 rounded-md border bg-card px-2 text-sm" aria-label="Tipo de documento">
          {TYPE_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        <Input value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} type="date" className="h-9 w-40" />
        <Button type="submit" variant="outline">Adicionar documento</Button>
      </form>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <Button key={item.id} size="sm" variant={filter === item.id ? "default" : "outline"} onClick={() => setFilter(item.id)}>
            {item.label}
          </Button>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        {visible.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ainda não há documentos neste filtro.</p>
        ) : null}
        {visible.map(({ document, tone }) => (
          <article key={document.id} className="grid gap-2 rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10 sm:grid-cols-[minmax(0,1.4fr)_auto] sm:items-center">
            <div>
              <p className="text-xs text-muted-foreground">{document.typeLabel || TYPE_OPTIONS.find((item) => item.value === document.docType)?.label || document.group}</p>
              <h2 className="text-sm font-medium">{document.name}</h2>
              <p className="text-xs text-muted-foreground">
                {document.issuer || "Sem emissor"}
                {document.reference ? ` · ${document.reference}` : ""}
                {document.expiresAt ? ` · validade ${formatDateShort(document.expiresAt)}` : " · sem data de validade"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusPill tone={toneForDoc(tone)}>{document.validityLabel || DOC_TONE_LABEL[tone]}</StatusPill>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  downloadVaultDocument(document.id, `${document.name}.txt`).catch((caught: unknown) => {
                    toast.error(caught instanceof ApiError ? caught.message : "Não foi possível descarregar.")
                  })
                }}
              >
                Descarregar
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  deleteVaultDocument(document.id)
                    .then(reload)
                    .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível apagar."))
                }}
              >
                Apagar
              </Button>
            </div>
          </article>
        ))}
      </div>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="font-heading text-2xl">Subempreiteiros</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Os pedidos ficam registados na conta. O envio por email não está configurado.
          </p>
        </div>
        {can("subempreiteiros") ? (
          <>
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                createSubcontractor({ name: subName, documents: ["Alvará", "Seguro de acidentes de trabalho"] })
                  .then((body) => {
                    setSubs(body.data)
                    setSubName("")
                    toast.success("Subempreiteiro guardado.")
                  })
                  .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível guardar."))
              }}
            >
              <Input value={subName} onChange={(event) => setSubName(event.target.value)} placeholder="Nome" required className="h-9 max-w-xs" />
              <Button type="submit" variant="outline">Adicionar</Button>
            </form>
            {subs.length === 0 ? <p className="text-sm text-muted-foreground">Ainda não há subempreiteiros.</p> : null}
            <div className="grid gap-3 lg:grid-cols-3">
              {subs.map((sub) => (
                <article key={sub.id} className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                  <div>
                    <h3 className="font-medium">{sub.name}</h3>
                    <p className="text-xs text-muted-foreground">
                      {sub.nipc ? `NIPC ${sub.nipc}` : "Sem NIPC"}
                      {sub.specialty ? ` · ${sub.specialty}` : ""}
                    </p>
                  </div>
                  <ul className="flex flex-col gap-2">
                    {sub.documents.map((document) => {
                      const tone = document.requestedAt
                        ? "pedido"
                        : documentTone({ expiresAt: document.expiresAt, missing: document.missing })
                      return (
                        <li key={document.id} className="flex items-start justify-between gap-2">
                          <span className="text-sm">{document.name}</span>
                          <StatusPill tone={toneForDoc(tone)}>{DOC_TONE_LABEL[tone]}</StatusPill>
                        </li>
                      )
                    })}
                  </ul>
                  <Button
                    variant="outline"
                    onClick={() => {
                      requestSubcontractorDocuments(sub.id)
                        .then((body) => {
                          setSubs(body.data)
                          toast.success(body.message)
                        })
                        .catch((caught: unknown) => toast.error(caught instanceof ApiError ? caught.message : "Não foi possível registar o pedido."))
                    }}
                  >
                    Registar pedido
                  </Button>
                </article>
              ))}
            </div>
          </>
        ) : (
          <UpgradeNote minPlan="full">A recolha junto de subempreiteiros está no plano Full.</UpgradeNote>
        )}
      </section>

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Dossiê de habilitação</DialogTitle>
            <DialogDescription>
              {can("partilha")
                ? "A ligação abre os documentos ainda válidos desta conta. Não inclui documentos já expirados."
                : "A partilha do dossiê começa no plano Plus."}
            </DialogDescription>
          </DialogHeader>
          {can("partilha") && token ? (
            <p className="rounded-lg bg-muted px-3 py-2 font-mono text-xs break-all">
              {withBasePath(sharePath(token))}
            </p>
          ) : null}
          {!can("partilha") ? (
            <UpgradeNote minPlan="plus">Um gestor ou administrador no plano Plus gera a ligação.</UpgradeNote>
          ) : null}
          <DialogFooter>
            {can("partilha") && token ? (
              <>
                <Button variant="outline" onClick={() => void copyLink()}>Copiar ligação</Button>
                <Link href={sharePath(token)} className="text-sm underline" target="_blank">Abrir página</Link>
              </>
            ) : (
              <Button variant="outline" onClick={() => setShareOpen(false)}>Fechar</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-heading text-3xl tabular-nums">{value}</p>
    </div>
  )
}
