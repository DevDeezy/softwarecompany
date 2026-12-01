"use client"

import { useState } from "react"
import { toast } from "sonner"
import { PageHeader, StatusPill, UpgradeNote } from "@/components/common"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { formatDate, formatDateShort } from "@/lib/format"
import { DOC_TONE_LABEL, toneForDoc } from "@/lib/labels"
import { withBasePath } from "@/lib/base-path"
import {
  sharePath,
  subDocumentTone,
  SUBCONTRACTORS,
  vaultWithTone,
} from "@/lib/queries"
import { useWorkspace } from "@/lib/workspace"
import { COMPANY } from "@/mock/company"
import { cn } from "@/lib/utils"
import type { DocTone } from "@/lib/types"
import Link from "next/link"

const FILTERS: { id: "todos" | DocTone; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "valido", label: "Válidos" },
  { id: "a-expirar", label: "A expirar" },
  { id: "expirado", label: "Expirados" },
]

export function VaultView() {
  const { can, subRequests, requestSubDocument } = useWorkspace()
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("todos")
  const [shareOpen, setShareOpen] = useState(false)
  const documents = vaultWithTone()
  const visible = documents.filter((item) => filter === "todos" || item.tone === filter)
  const counts = {
    valido: documents.filter((item) => item.tone === "valido").length,
    "a-expirar": documents.filter((item) => item.tone === "a-expirar").length,
    expirado: documents.filter((item) => item.tone === "expirado").length,
  }

  async function copyLink() {
    const url = `${window.location.origin}${withBasePath(sharePath())}`
    try {
      await navigator.clipboard.writeText(url)
      toast.success("Ligação copiada. Não expira nesta demonstração.")
    } catch {
      toast.error("Não foi possível copiar. Abra a ligação e copie o endereço.")
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow="Habilitação"
        title="Cofre de conformidade"
        description={`Documentos da ${COMPANY.name}. As validades estão calculadas face a 1 de dezembro de 2026.`}
        actions={
          can("partilha") ? (
            <Button onClick={() => setShareOpen(true)}>Partilhar dossiê</Button>
          ) : (
            <Button variant="outline" onClick={() => setShareOpen(true)}>
              Partilhar dossiê
            </Button>
          )
        }
      />

      <section className="grid gap-3 sm:grid-cols-3">
        <Count label="Válidos" value={counts.valido} />
        <Count label="A expirar em 30 dias" value={counts["a-expirar"]} />
        <Count label="Expirados" value={counts.expirado} />
      </section>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <Button
            key={item.id}
            size="sm"
            variant={filter === item.id ? "default" : "outline"}
            onClick={() => setFilter(item.id)}
          >
            {item.label}
          </Button>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        {visible.map(({ document, tone }) => (
          <article
            key={document.id}
            className="grid gap-2 rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10 sm:grid-cols-[minmax(0,1.4fr)_auto] sm:items-center"
          >
            <div>
              <p className="text-xs text-muted-foreground">{document.group}</p>
              <h2 className="text-sm font-medium">{document.name}</h2>
              <p className="text-xs text-muted-foreground">
                {document.issuer} · {document.reference}
                {document.expiresAt
                  ? ` · validade ${formatDateShort(document.expiresAt)}`
                  : " · validade indeterminada"}
              </p>
              {document.note ? (
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  {document.note}
                </p>
              ) : null}
            </div>
            <StatusPill tone={toneForDoc(tone)}>{DOC_TONE_LABEL[tone]}</StatusPill>
          </article>
        ))}
      </div>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="font-heading text-2xl">Subempreiteiros</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Recolha simulada de alvarás, seguros e certidões de quem entra na
            proposta. Não parte nenhum pedido real.
          </p>
        </div>
        {can("subempreiteiros") ? (
          <div className="grid gap-3 lg:grid-cols-3">
            {SUBCONTRACTORS.map((sub) => {
              const missing = sub.documents.filter(
                (document) =>
                  subDocumentTone(document, subRequests) === "em-falta" ||
                  subDocumentTone(document, subRequests) === "expirado",
              )
              return (
                <article
                  key={sub.id}
                  className="flex flex-col gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10"
                >
                  <div>
                    <h3 className="font-medium">{sub.name}</h3>
                    <p className="text-xs text-muted-foreground">
                      NIPC {sub.nipc} · {sub.specialty}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {sub.contact} · {sub.email}
                    </p>
                  </div>
                  <ul className="flex flex-col gap-2">
                    {sub.documents.map((document) => {
                      const tone = subDocumentTone(document, subRequests)
                      return (
                        <li key={document.id} className="flex items-start justify-between gap-2">
                          <span className="text-sm">
                            {document.name}
                            {document.expiresAt ? (
                              <span className="block text-xs text-muted-foreground">
                                {formatDate(document.expiresAt)}
                              </span>
                            ) : null}
                          </span>
                          <StatusPill tone={toneForDoc(tone)}>
                            {DOC_TONE_LABEL[tone]}
                          </StatusPill>
                        </li>
                      )
                    })}
                  </ul>
                  <Button
                    variant="outline"
                    disabled={missing.length === 0}
                    onClick={() => {
                      missing.forEach((document) => requestSubDocument(document.id))
                      toast.success(
                        "Pedido simulado. Não foi enviado email nem mensagem.",
                      )
                    }}
                  >
                    {missing.length === 0
                      ? "Nada a pedir"
                      : "Pedir documentos em falta"}
                  </Button>
                </article>
              )
            })}
          </div>
        ) : (
          <UpgradeNote minPlan="full">
            A recolha junto de subempreiteiros está no plano Full. Os nomes da
            cadeia de demonstração ficam visíveis ao mudar o plano.
          </UpgradeNote>
        )}
      </section>

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Dossiê de habilitação</DialogTitle>
            <DialogDescription>
              {can("partilha")
                ? "A ligação abre uma página de leitura, sem entrada na conta. Nesta fase não expira e não regista quem a abriu."
                : "A partilha do dossiê começa no plano Plus."}
            </DialogDescription>
          </DialogHeader>
          {can("partilha") ? (
            <>
              <p className="rounded-lg bg-muted px-3 py-2 font-mono text-xs break-all">
                {withBasePath(sharePath())}
              </p>
              <p className="text-sm text-muted-foreground">
                Inclui o alvará, os seguros, as certidões fiscais e os ISO que
                ainda servem para uma proposta. O comprovativo do IMPIC já
                expirado fica de fora do pacote.
              </p>
            </>
          ) : (
            <UpgradeNote minPlan="plus">
              Um gestor ou administrador no plano Plus gera a ligação de
              partilha.
            </UpgradeNote>
          )}
          <DialogFooter>
            {can("partilha") ? (
              <>
                <Button variant="outline" onClick={copyLink}>
                  Copiar ligação
                </Button>
                <Link
                  href={sharePath()}
                  className={cn(buttonVariants())}
                  target="_blank"
                >
                  Abrir página
                </Link>
              </>
            ) : (
              <Button variant="outline" onClick={() => setShareOpen(false)}>
                Fechar
              </Button>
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
