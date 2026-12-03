"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { PageHeader, StatusPill } from "@/components/common"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { daysUntil, formatDateShort, formatEUR } from "@/lib/format"
import {
  DOC_TONE_LABEL,
  TENDER_STATUS_LABEL,
  toneForDoc,
  toneForTender,
} from "@/lib/labels"
import { tenderPath } from "@/lib/paths"
import {
  documentTone,
  expiredDocuments,
  expiringDocuments,
  tenderStatus,
  vaultWithTone,
} from "@/lib/queries"
import { fetchRemoteTenders, isRemoteEnabled } from "@/lib/remote-api"
import { useWorkspace } from "@/lib/workspace"
import { COMPANY } from "@/mock/company"
import type { Tender } from "@/lib/types"
import { ROLE_LABELS } from "@/mock/taxonomy"

export function DashboardView() {
  const { user, plan, proposals } = useWorkspace()
  const [openRows, setOpenRows] = useState<Tender[]>([])
  const [openTotal, setOpenTotal] = useState(0)
  const [soon, setSoon] = useState<Tender[]>([])
  const [soonTotal, setSoonTotal] = useState(0)

  useEffect(() => {
    if (!isRemoteEnabled()) return
    const until = new Date()
    until.setUTCDate(until.getUTCDate() + 14)
    const deadlineTo = until.toISOString().slice(0, 10)
    let cancelled = false
    fetchRemoteTenders({ status: "open", sort: "deadline-asc", limit: 5 })
      .then((page) => {
        if (cancelled) return
        setOpenRows(page.data)
        setOpenTotal(page.total)
      })
      .catch(() => {
        if (!cancelled) {
          setOpenRows([])
          setOpenTotal(0)
        }
      })
    fetchRemoteTenders({ status: "open", sort: "deadline-asc", deadlineTo, limit: 5 })
      .then((page) => {
        if (cancelled) return
        setSoon(page.data.filter((tender) => tender.deadline))
        setSoonTotal(page.total)
      })
      .catch(() => {
        if (!cancelled) {
          setSoon([])
          setSoonTotal(0)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (!user) return null
  const expiring = expiringDocuments(30)
  const expired = expiredDocuments()
  const vault = vaultWithTone()
  const validCount = vault.filter((item) => item.tone === "valido").length
  const activeProposals = proposals.filter((item) => item.status !== "submetida")
  const firstName = user.name.split(" ")[0]
  const seatLimit = plan.seats

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow={COMPANY.shortName}
        title={`Olá, ${firstName}`}
        description={`Plano ${plan.name} · perfil ${ROLE_LABELS[user.role]}. Os concursos vêm dos anúncios importados de dados.gov.pt.`}
      />

      {user.role === "admin" ? (
        <Card className="bg-primary text-primary-foreground">
          <CardHeader>
            <CardTitle className="text-primary-foreground">
              Vista de administração
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm sm:grid-cols-3">
            <div>
              <p className="text-primary-foreground/70">Lugares</p>
              <p className="font-heading mt-1 text-2xl">
                {seatLimit ? String(seatLimit) : "Sem limite"}
              </p>
              <p className="mt-1 text-primary-foreground/70">Lugares incluídos no plano</p>
            </div>
            <div>
              <p className="text-primary-foreground/70">Plano</p>
              <p className="font-heading mt-1 text-2xl">{plan.name}</p>
              <p className="text-primary-foreground/70">
                {formatEUR(plan.price)} / mês, s/ IVA
              </p>
            </div>
            <div>
              <p className="text-primary-foreground/70">Propostas em curso</p>
              <p className="font-heading mt-1 text-2xl">{activeProposals.length}</p>
              <Link href="/propostas" className="underline underline-offset-4">
                Abrir propostas
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Concursos em aberto"
          value={String(openTotal)}
          hint="Anúncios com prazo por cumprir ou sem data limite."
        />
        <Kpi
          label="Prazos em 14 dias"
          value={String(soonTotal)}
          hint="Contagem na base, não só os cinco listados."
        />
        <Kpi
          label="Documentos a renovar"
          value={String(expiring.length)}
          hint={
            expired.length
              ? `${expired.length} já expirado${expired.length > 1 ? "s" : ""}.`
              : "Nada expirado na empresa."
          }
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Próximos concursos em aberto</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {openRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">Ainda não há anúncios em aberto nesta base.</p>
            ) : null}
            {openRows.map((tender) => {
              const status = tenderStatus(tender)
              return (
                <Link
                  key={tender.id}
                  href={tenderPath(tender.id)}
                  className="flex flex-col gap-1 rounded-lg border px-3 py-2.5 transition-colors hover:bg-muted/60 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {tender.title}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {tender.entity}
                      {tender.distrito ? ` · ${tender.distrito}` : ""}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-sm tabular-nums">
                      {tender.estimatedValue ? formatEUR(tender.estimatedValue) : "—"}
                    </span>
                    <StatusPill tone={toneForTender(status)}>
                      {TENDER_STATUS_LABEL[status]}
                    </StatusPill>
                  </span>
                </Link>
              )
            })}
            <Link
              href="/concursos"
              className="pt-1 text-sm text-primary underline-offset-4 hover:underline"
            >
              Ver a base completa
            </Link>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Prazos a chegar</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {soon.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhum prazo nos próximos 14 dias.
              </p>
            ) : (
              soon.map((tender) => (
                <Link
                  key={tender.id}
                  href={tenderPath(tender.id)}
                  className="flex items-start justify-between gap-3"
                >
                  <span>
                    <span className="block text-sm font-medium">{tender.entity}</span>
                    <span className="line-clamp-2 text-xs text-muted-foreground">
                      {tender.title}
                    </span>
                  </span>
                  <span className="text-right text-xs">
                    <span className="block font-medium">
                      {formatDateShort(tender.deadline)}
                    </span>
                    <span className="text-warning">
                      {daysUntil(tender.deadline)} dias
                    </span>
                  </span>
                </Link>
              ))
            )}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Documentos a vencer</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {expiring.length === 0 && expired.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhum documento da empresa expira nos próximos 30 dias.
              </p>
            ) : null}
            {[...expired, ...expiring].map((document) => {
              const tone = documentTone(document)
              return (
                <Link
                  key={document.id}
                  href="/cofre"
                  className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2"
                >
                  <span>
                    <span className="block text-sm font-medium">{document.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {document.issuer}
                      {document.expiresAt
                        ? ` · ${formatDateShort(document.expiresAt)}`
                        : ""}
                    </span>
                  </span>
                  <StatusPill tone={toneForDoc(tone)}>{DOC_TONE_LABEL[tone]}</StatusPill>
                </Link>
              )
            })}
            <p className="text-xs text-muted-foreground">
              {validCount} documentos da empresa estão dentro da validade.
            </p>
          </CardContent>
        </Card>

        {user.role !== "colaborador" ? (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Atividade da equipa</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <p className="text-sm leading-6 text-muted-foreground">
                A atividade da equipa deixa de usar os concursos de demonstração. Os movimentos novos aparecem nas propostas desta conta.
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>O seu perfil</CardTitle>
            </CardHeader>
            <CardContent className="text-sm leading-6 text-muted-foreground">
              Como colaborador, consulta concursos, alertas, o cofre e as
              propostas. Regras, lugares e a geração de novos rascunhos ficam
              com a gestão.
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  )
}

function Kpi({
  label,
  value,
  hint,
}: {
  label: string
  value: string
  hint: string
}) {
  return (
    <Card>
      <CardHeader>
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <CardTitle className="font-heading text-2xl tabular-nums sm:text-3xl">
          {value}
        </CardTitle>
      </CardHeader>
      <CardContent className="text-xs leading-5 text-muted-foreground">
        {hint}
      </CardContent>
    </Card>
  )
}
