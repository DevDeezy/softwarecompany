"use client"

import Link from "next/link"
import { PageHeader, StatusPill } from "@/components/common"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { daysUntil, formatDateShort, formatEUR } from "@/lib/format"
import {
  DOC_TONE_LABEL,
  TENDER_STATUS_LABEL,
  toneForDoc,
  toneForTender,
} from "@/lib/labels"
import {
  documentTone,
  expiredDocuments,
  expiringDocuments,
  openCoveredTenders,
  tenderStatus,
  upcomingDeadlines,
  vaultWithTone,
} from "@/lib/queries"
import { useWorkspace } from "@/lib/workspace"
import { ACTIVITY, COMPANY, USERS } from "@/mock/company"
import { ROLE_LABELS } from "@/mock/taxonomy"
import { formatDateTime } from "@/lib/format"

export function DashboardView() {
  const { user, plan, proposals } = useWorkspace()
  if (!user) return null

  const covered = [...openCoveredTenders()].sort((a, b) =>
    a.deadline.localeCompare(b.deadline),
  )
  const pipeline = covered.reduce((sum, tender) => sum + tender.estimatedValue, 0)
  const deadlines = upcomingDeadlines(14)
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
        description={`Alvará n.º ${COMPANY.alvara} · plano ${plan.name} · perfil ${ROLE_LABELS[user.role]}. Os números abaixo usam a base simulada, com referência a 1 de dezembro de 2026.`}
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
                {USERS.length}
                {seatLimit ? ` / ${seatLimit}` : ""}
              </p>
              {seatLimit ? (
                <Progress
                  value={Math.min(100, (USERS.length / seatLimit) * 100)}
                  className="mt-2 max-w-48"
                />
              ) : (
                <p className="mt-1 text-primary-foreground/70">Sem limite indicado</p>
              )}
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
          label="Concursos cobertos em aberto"
          value={String(covered.length)}
          hint="A classe do alvará chega à subcategoria pedida."
        />
        <Kpi
          label="Valor coberto em aberto"
          value={formatEUR(pipeline)}
          hint="Soma dos preços base compatíveis."
        />
        <Kpi
          label="Prazos em 14 dias"
          value={String(deadlines.length)}
          hint="Inclui concursos fora do alvará."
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
            <CardTitle>Concursos recentes compatíveis</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {covered.slice(0, 5).map((tender) => {
              const status = tenderStatus(tender)
              return (
                <Link
                  key={tender.id}
                  href={`/concursos/${tender.id}`}
                  className="flex flex-col gap-1 rounded-lg border px-3 py-2.5 transition-colors hover:bg-muted/60 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {tender.title}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {tender.entity} · {tender.distrito}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-sm tabular-nums">
                      {formatEUR(tender.estimatedValue)}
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
            {deadlines.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhum prazo nos próximos 14 dias.
              </p>
            ) : (
              deadlines.map((tender) => (
                <Link
                  key={tender.id}
                  href={`/concursos/${tender.id}`}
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
              {ACTIVITY.map((item) => (
                <p key={item.id} className="text-sm leading-6">
                  <span className="font-medium">{item.actor}</span> {item.text}
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {formatDateTime(item.at)}
                  </span>
                </p>
              ))}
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
