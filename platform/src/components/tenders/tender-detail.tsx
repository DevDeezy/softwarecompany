"use client"

import Link from "next/link"
import { RelatedContracts } from "@/components/contracts/related-contracts"
import { TenderInsightsCard } from "@/components/tenders/tender-insights"
import { ContextChatDrawer } from "@/components/assistant/context-chat-drawer"
import { Button } from "@/components/ui/button"
import { downloadDeadlineIcs } from "@/lib/calendar-ics"
import { DetailView } from "@/components/records/detail-view"
import { buttonVariants } from "@/components/ui/button"
import { UpgradeNote } from "@/components/common"
import { buildDetail, type DetailSection } from "@/lib/record-details"
import { readLocation } from "@/components/records/location-map"
import { useWorkspace } from "@/lib/workspace"
import { cn } from "@/lib/utils"

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : ""
}

function sectionsOf(record: Record<string, unknown>) {
  const incoming = record.sections
  if (Array.isArray(incoming) && incoming.length > 0 && incoming.every(isSection)) {
    return incoming as DetailSection[]
  }
  return buildDetail(record, "tender").sections
}

function isSection(value: unknown): value is DetailSection {
  if (!value || typeof value !== "object") return false
  const section = value as DetailSection
  return typeof section.title === "string" && Array.isArray(section.fields)
}

function deadlineStatus(value: unknown) {
  const day = text(value).slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return ""
  const today = new Date().toISOString().slice(0, 10)
  if (day < today) return "Encerrado"
  const end = Date.parse(`${day}T00:00:00Z`)
  const start = Date.parse(`${today}T00:00:00Z`)
  const left = Math.round((end - start) / 86_400_000)
  if (left <= 7) return "A encerrar"
  return "Aberto"
}

export function TenderDetail({ record }: { record: Record<string, unknown> }) {
  const { can } = useWorkspace()
  const extra = record.extra && typeof record.extra === "object" ? (record.extra as Record<string, unknown>) : {}
  const title = text(record.title) || text(record.object) || "Concurso"
  const announcement = text(record.announcement_number ?? record.announcementNumber)
  const entity = text(record.contracting_authority_name ?? record.authorityName)
  const nif = text(record.contracting_authority_nif ?? record.authorityNif)
  const place = [text(record.municipality) || text(extra.municipality), text(record.district) || text(extra.district)]
    .filter(Boolean)
    .join(", ")
  const subtitle = [entity, nif ? `NIF ${nif}` : "", place].filter(Boolean).join(" · ")
  const procedure = text(record.procedure_label ?? record.procedureLabel)
  const summary = text(record.ai_summary ?? record.aiSummary)
  const sections = sectionsOf(record)
  const contractType = sections
    .flatMap((section) => section.fields)
    .find((field) => field.label === "Tipo de contrato")?.value
  const badges = [deadlineStatus(record.deadline), procedure, contractType].filter((item): item is string => Boolean(item))
  const id = text(record.id)

  return (
    <DetailView
      backHref="/concursos"
      backLabel="Voltar aos concursos"
      kicker={announcement}
      title={title}
      subtitle={subtitle}
      badges={badges}
      sections={sections}
      location={readLocation(record.location)}
    >
      {id ? <ContextChatDrawer scope="tender" id={id} /> : null}
      {text(record.deadline) ? (
        <Button
          type="button"
          variant="outline"
          className="h-10 w-fit"
          onClick={() => downloadDeadlineIcs({
            uid: id || announcement || title,
            title,
            reference: announcement,
            authority: entity,
            deadline: text(record.deadline),
            deadlineTime: text(record.deadline_time ?? record.deadlineTime) || null,
          })}
        >
          Adicionar ao calendário (.ics)
        </Button>
      ) : null}
      {id ? <TenderInsightsCard tenderId={id} /> : null}
      {summary && summary !== text(record.object) ? (
        <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-medium">Resumo</h2>
          <p className="mt-2 text-sm leading-6">{summary}</p>
        </section>
      ) : null}
      {id && can("propostas") ? (
        <div className="flex flex-wrap gap-2">
          <Link href={`/propostas/nova?concurso=${encodeURIComponent(id)}`} className={cn(buttonVariants(), "h-10 w-fit")}>
            Gerar rascunho de proposta
          </Link>
          <Link href={`/propostas/nova?concurso=${encodeURIComponent(id)}&ia=1`} className={cn(buttonVariants({ variant: "outline" }), "h-10 w-fit")}>
            Criar e preencher com IA
          </Link>
        </div>
      ) : (
        <UpgradeNote minPlan="plus">O gerador de propostas abre a partir do plano Plus.</UpgradeNote>
      )}
      <RelatedContracts announcementNumber={announcement} />
    </DetailView>
  )
}
