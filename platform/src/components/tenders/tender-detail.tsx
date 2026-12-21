"use client"

import Link from "next/link"
import { Sparkles } from "lucide-react"
import { StatusPill, UpgradeNote } from "@/components/common"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { deadlinePhrase, formatDate, formatEUR } from "@/lib/format"
import { TENDER_STATUS_LABEL, toneForTender } from "@/lib/labels"
import {
  CONTRACT_LABELS,
  PROCEDURE_LABELS,
} from "@/mock/taxonomy"
import {
  coverageFor,
  habilitacao,
  tenderStatus,
} from "@/lib/queries"
import { useWorkspace } from "@/lib/workspace"
import { RelatedContracts } from "@/components/contracts/related-contracts"
import { cn } from "@/lib/utils"
import type { Tender } from "@/lib/types"

export function TenderDetail({ tender }: { tender: Tender }) {
  const { can } = useWorkspace()
  const status = tenderStatus(tender)
  const licence = tender.subcategoryId
    ? safeHabilitacao(tender.subcategoryId, tender.alvaraClass || 1)
    : null
  const cover = tender.subcategoryId ? safeCoverage(tender) : null
  const canReadSummary = can("resumo-ia")
  const canDraft = can("propostas")

  const dates = [
    { label: "Publicação", value: formatDate(tender.publishedAt) },
    { label: "Esclarecimentos até", value: formatDate(tender.clarificationsUntil) },
    { label: "Erros e omissões até", value: formatDate(tender.errorsUntil) },
    {
      label: "Propostas",
      value: `${formatDate(tender.deadline)}, ${tender.deadlineTime}`,
    },
    { label: "Abertura das propostas", value: formatDate(tender.openingAt) },
  ]

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div>
        <Link
          href="/concursos"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Voltar aos concursos
        </Link>
        <p className="mt-3 text-xs font-medium tracking-[0.16em] text-copper uppercase">
          {tender.reference}
        </p>
        <h1 className="font-heading mt-1 text-3xl tracking-tight sm:text-4xl">
          {tender.title}
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          {tender.entity} · {tender.concelho}, {tender.distrito} ·{" "}
          {tender.procedureCode}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <StatusPill tone={toneForTender(status)}>
            {TENDER_STATUS_LABEL[status]}
          </StatusPill>
          {cover ? (
            <StatusPill tone={cover.ok ? "success" : "warning"}>
              {cover.ok ? "Coberto pelo alvará" : "Fora do alvará"}
            </StatusPill>
          ) : null}
          <StatusPill tone="info">{PROCEDURE_LABELS[tender.procedure]}</StatusPill>
          <StatusPill tone="neutral">{CONTRACT_LABELS[tender.contractType]}</StatusPill>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(18rem,0.9fr)]">
        <div className="flex flex-col gap-4">
          <Card className="border-copper/30">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="size-4 text-copper" />
                Resumo em linguagem corrente
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Texto de demonstração preparado à mão. Nesta fase não há chamada
                a um modelo.
              </p>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              {canReadSummary ? (
                <>
              <p className="text-sm leading-7">{tender.aiSummary}</p>
              <dl className="grid gap-3 sm:grid-cols-2">
                <Fact
                  label={tender.priceLabel}
                  value={`${formatEUR(tender.estimatedValue)}, sem IVA`}
                />
                <Fact
                  label="Prazo de propostas"
                  value={`${formatDate(tender.deadline)} · ${deadlinePhrase(tender.deadline)}`}
                />
                <Fact label="Caução provisória" value={tender.provisionalGuarantee} />
                <Fact label="Caução definitiva" value={tender.definitiveGuarantee} />
                <Fact label="Penalidades" value={tender.penalties} />
                <Fact
                  label="Prazo de execução"
                  value={`${tender.executionMonths} meses`}
                />
              </dl>
              <div>
                <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  Obrigações que saltam à vista
                </p>
                <ul className="mt-2 flex flex-col gap-1.5 text-sm">
                  {tender.obligations.map((item) => (
                    <li key={item} className="flex gap-2">
                      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-copper" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
                </>
              ) : (
                <UpgradeNote minPlan="plus">
                  O resumo explica, em linguagem corrente, as datas, as
                  penalidades, as cauções, as obrigações e o preço base. Mude o
                  plano de demonstração para Plus ou superior.
                </UpgradeNote>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Objeto do contrato</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm leading-6">
              <p>{tender.object}</p>
              <p className="text-muted-foreground">
                CPV {tender.cpv} — {tender.cpvLabel}.
              </p>
              <SourceLinks tender={tender} />
              {tender.lots ? (
                <div>
                  <p className="font-medium">Lotes</p>
                  <ul className="mt-1 list-disc pl-5">
                    {tender.lots.map((lot) => (
                      <li key={lot}>{lot}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Ficha</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              <Fact label="Entidade adjudicante" value={`${tender.entity} (${tender.entityKind})`} />
              <Fact
                label="Habilitação exigida"
                value={licence ? `${licence.long}. ${licence.subcategory.name}.` : "Não indicada no anúncio."}
              />
              <Fact label="Face ao nosso alvará" value={cover?.reason ?? "Sem categoria para comparar."} />
              <Fact label={tender.priceLabel} value={`${formatEUR(tender.estimatedValue)}, sem IVA`} />
              {canDraft ? (
                <Link
                  href={`/propostas/nova?concurso=${encodeURIComponent(tender.id)}`}
                  className={cn(buttonVariants(), "mt-1 h-10")}
                >
                  Gerar rascunho de proposta
                </Link>
              ) : (
                <UpgradeNote minPlan="plus">
                  O gerador de propostas abre a partir do plano Plus.
                </UpgradeNote>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Datas</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {dates.map((item) => (
                <div key={item.label} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">{item.label}</span>
                  <span className="text-right font-medium">{item.value}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
        <RelatedContracts announcementNumber={tender.reference} />
      </div>
    </div>
  )
}

function SourceLinks({ tender }: { tender: Tender }) {
  const dre = tender.sourceUrl?.includes("diariodarepublica.pt") ? tender.sourceUrl : null
  const pdf = tender.pdfUrl
  if (!dre && !pdf && !tender.baseUrl) {
    return (
      <p className="text-muted-foreground">
        Fonte indicada no anúncio: {tender.platform}.
      </p>
    )
  }
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {dre ? (
        <a href={dre} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
          Diário da República
        </a>
      ) : null}
      {pdf ? (
        <a href={pdf} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
          PDF do anúncio
        </a>
      ) : null}
      {tender.baseUrl ? (
        <a href={tender.baseUrl} target="_blank" rel="noopener noreferrer" className="underline-offset-4 hover:underline">
          Ver no BASE
        </a>
      ) : null}
    </p>
  )
}

function safeHabilitacao(id: string, classe: number) {
  try {
    return habilitacao(id, classe)
  } catch {
    return null
  }
}

function safeCoverage(tender: Tender) {
  try {
    return coverageFor(tender)
  } catch {
    return null
  }
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm leading-5">{value}</dd>
    </div>
  )
}
