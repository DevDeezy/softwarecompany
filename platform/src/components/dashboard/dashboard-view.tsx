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
import { fetchDashboard, isRemoteEnabled } from "@/lib/remote-api"
import { useDelayedFlag } from "@/lib/use-delayed-flag"
import { DashboardSkeleton } from "@/components/skeletons/page-skeletons"
import { useWorkspace } from "@/lib/workspace"
import { ROLE_LABELS } from "@/mock/taxonomy"

type Dash = Awaited<ReturnType<typeof fetchDashboard>>

export function DashboardView() {
  const { user, plan } = useWorkspace()
  const [dash, setDash] = useState<Dash | null>(null)
  const [dashReady, setDashReady] = useState(!isRemoteEnabled())
  const showSkeleton = useDelayedFlag(!dashReady)

  useEffect(() => {
    if (!isRemoteEnabled()) return
    let cancelled = false
    fetchDashboard()
      .then((body) => {
        if (!cancelled) setDash(body)
      })
      .catch(() => {
        if (!cancelled) setDash(null)
      })
      .finally(() => {
        if (!cancelled) setDashReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (!user) return null
  if (!dashReady) return showSkeleton ? <DashboardSkeleton /> : null
  const expiring = dash?.documents.filter((document) => {
    if (!document.expiresAt || document.indefinite) return false
    const days = daysUntil(document.expiresAt)
    return days >= 0 && days <= 30
  }) ?? []
  const expired = dash?.documents.filter((document) => {
    if (!document.expiresAt || document.indefinite) return false
    return daysUntil(document.expiresAt) < 0
  }) ?? []
  const validCount = dash?.validDocuments ?? 0
  const activeProposals = dash?.activeProposals ?? 0
  const openRows = dash?.open ?? []
  const openTotal = dash?.openTenders ?? 0
  const soon = dash?.soon ?? []
  const soonTotal = dash?.soonTenders ?? 0
  const firstName = user.name.split(" ")[0]
  const seatLimit = plan.seats

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        eyebrow={user.email}
        title={`Olá, ${firstName}`}
        description={`Plano ${plan.name} · perfil ${ROLE_LABELS[user.role]}. Os números vêm da base desta instalação.`}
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
              <p className="font-heading mt-1 text-2xl">{activeProposals}</p>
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
              const status = tender.deadline && tender.deadline < new Date().toISOString().slice(0, 10) ? "encerrado" : "aberto"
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
                      {tender.entity || "Entidade por indicar"}
                      {tender.district ? ` · ${tender.district}` : ""}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-sm tabular-nums">
                      {tender.estimatedValue ? formatEUR(Number(tender.estimatedValue)) : "—"}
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
                    <span className="block text-sm font-medium">{tender.entity || "Entidade por indicar"}</span>
                    <span className="line-clamp-2 text-xs text-muted-foreground">
                      {tender.title}
                    </span>
                  </span>
                  <span className="text-right text-xs">
                    <span className="block font-medium">
                      {tender.deadline ? formatDateShort(tender.deadline) : "Sem prazo"}
                    </span>
                    <span className="text-warning">
                      {tender.deadline ? `${daysUntil(tender.deadline)} dias` : ""}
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
                      {document.issuer || "Sem emissor"}
                      {document.expiresAt ? ` · ${formatDateShort(document.expiresAt)}` : ""}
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
              {(dash?.activity.length ?? 0) === 0 ? (
                <p className="text-sm leading-6 text-muted-foreground">Ainda não há propostas nesta conta.</p>
              ) : (
                dash?.activity.map((item) => (
                  <Link key={item.id} href={`/propostas/ver/?id=${item.id}`} className="text-sm">
                    <span className="block font-medium">{item.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {item.author || "Sem autor"} · {item.status} · {formatDateShort(item.updatedAt)}
                    </span>
                  </Link>
                ))
              )}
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
