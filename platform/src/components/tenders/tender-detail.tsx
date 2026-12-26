"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import {
  Bookmark,
  Building2,
  CalendarDays,
  FileText,
  Landmark,
  Scale,
  Share2,
  Wallet,
} from "lucide-react"
import { toast } from "sonner"
import { RelatedContracts } from "@/components/contracts/related-contracts"
import { TenderInsightsCard } from "@/components/tenders/tender-insights"
import { ContextChatDrawer } from "@/components/assistant/context-chat-drawer"
import { Button } from "@/components/ui/button"
import { downloadDeadlineIcs } from "@/lib/calendar-ics"
import { UpgradeNote } from "@/components/common"
import { buildDetail, externalLinkLabel, type DetailField, type DetailSection } from "@/lib/record-details"
import { readLocation } from "@/components/records/location-map"
import { LocationMap } from "@/components/records/location-map"
import { useWorkspace } from "@/lib/workspace"
import { BackLink } from "@/components/shell/back-link"
import { companyPath, proposalPath } from "@/lib/paths"
import { fetchFollows, fetchProposals, followEntity, unfollowEntity, apiBaseUrl } from "@/lib/remote-api"
import { readToken } from "@/lib/session"
import { PROPOSAL_STATUS_LABEL } from "@/lib/labels"
import type { ProposalStatus } from "@/lib/types"

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : value == null ? "" : String(value).trim()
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

const TABS = [
  { id: "resumo", label: "Resumo" },
  { id: "detalhes", label: "Detalhes" },
  { id: "documentos", label: "Documentos" },
  { id: "propostas", label: "Propostas" },
] as const

export function TenderDetail({ record }: { record: Record<string, unknown> }) {
  const { can } = useWorkspace()
  const extra = record.extra && typeof record.extra === "object" ? (record.extra as Record<string, unknown>) : {}
  const title = text(record.title) || text(record.object) || "Concurso"
  const announcement = text(record.announcement_number ?? record.announcementNumber)
  const entity = text(record.contracting_authority_name ?? record.authorityName)
  const nif = text(record.contracting_authority_nif ?? record.authorityNif)
  const summary = text(record.ai_summary ?? record.aiSummary)
  const sections = sectionsOf(record)
  const status = deadlineStatus(record.deadline)
  const id = text(record.id)
  const location = readLocation(record.location)
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("resumo")
  const [assistantOpen, setAssistantOpen] = useState(true)
  const [saved, setSaved] = useState(false)
  const [proposals, setProposals] = useState<{ id: string; title: string; status: string }[]>([])
  const [uploads, setUploads] = useState<{ id: string; filename: string; pageCount: number | null; charCount: number }[]>([])

  const byId = useMemo(() => Object.fromEntries(sections.map((section) => [section.id, section])), [sections])
  const prior = sections.flatMap((section) => section.fields).find((field) => field.label === "Anúncio anterior")

  useEffect(() => {
    if (!nif) return
    fetchFollows()
      .then((body) => setSaved(body.data.some((item) => item.nif === nif)))
      .catch(() => setSaved(false))
  }, [nif])

  useEffect(() => {
    if (!id) return
    fetchProposals()
      .then((body) => setProposals(body.data.filter((item) => item.tenderId === id)))
      .catch(() => setProposals([]))
    const token = readToken()
    fetch(`${apiBaseUrl()}/api/v1/tenders/${encodeURIComponent(id)}/chat`, {
      headers: token ? { authorization: `Bearer ${token}` } : undefined,
    })
      .then((response) => response.ok ? response.json() : null)
      .then((body: { documents?: { id: string; filename: string; pageCount: number | null; charCount: number }[] } | null) => {
        setUploads(body?.documents ?? [])
      })
      .catch(() => setUploads([]))
  }, [id])

  async function toggleSave() {
    if (!nif) {
      toast.error("Este anúncio não tem NIF da entidade para guardar.")
      return
    }
    try {
      if (saved) {
        await unfollowEntity(nif)
        setSaved(false)
        toast.success("Entidade removida da lista.")
      } else {
        await followEntity(nif)
        setSaved(true)
        toast.success("Entidade guardada.")
      }
    } catch {
      toast.error("Não foi possível atualizar a lista.")
    }
  }

  async function share() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast.success("Ligação copiada.")
    } catch {
      toast.error("Não foi possível copiar a ligação.")
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 xl:flex-row xl:items-start">
      <div className="min-w-0 flex-1">
        <BackLink fallback="/concursos" className="text-sm text-[#2563eb] hover:underline">
          ← Voltar aos concursos
        </BackLink>

        <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {status ? (
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${status === "Encerrado" ? "bg-slate-100 text-slate-600" : "bg-[#dcfce7] text-[#15803d]"}`}>
                <span className="size-1.5 rounded-full bg-current" />
                {status === "Aberto" ? "Concurso em aberto" : status === "A encerrar" ? "Concurso a encerrar" : "Concurso encerrado"}
              </span>
            ) : null}
            <h1 className="mt-2 text-[22px] leading-7 font-semibold tracking-tight text-[#0f172a] md:text-2xl">{title}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#64748b]">
              <Building2 className="size-4" />
              <span>{entity || "Entidade por indicar"}</span>
              {nif ? <span>| NIF {nif}</span> : null}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="rounded-full" onClick={() => void toggleSave()}>
              <Bookmark className="size-4" />
              {saved ? "Guardado" : "Guardar"}
            </Button>
            <Button type="button" variant="outline" className="rounded-full" onClick={() => void share()}>
              <Share2 className="size-4" />
              Partilhar
            </Button>
            {id && can("propostas") ? (
              <>
                <Link href={`/propostas/nova?concurso=${encodeURIComponent(id)}`} className="inline-flex h-9 items-center rounded-full bg-[#2563eb] px-3 text-sm font-medium text-white">
                  Criar proposta
                </Link>
                <Link href={`/propostas/nova?concurso=${encodeURIComponent(id)}&ia=1`} className="inline-flex h-9 items-center rounded-full border border-[#2563eb] px-3 text-sm font-medium text-[#2563eb]">
                  Criar e preencher com IA
                </Link>
              </>
            ) : (
              <UpgradeNote minPlan="plus">O gerador de propostas abre a partir do plano Plus.</UpgradeNote>
            )}
            <span className="xl:hidden">
              <Button type="button" variant="outline" className="rounded-full" onClick={() => setAssistantOpen(true)}>Assistente IA</Button>
            </span>
          </div>
        </div>

        <div className="mt-5 flex gap-1 overflow-x-auto border-b border-[#e2e8f0]">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`border-b-2 px-3 py-2 text-sm ${tab === item.id ? "border-[#2563eb] font-medium text-[#2563eb]" : "border-transparent text-[#64748b]"}`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-col gap-4">
          {tab === "resumo" ? (
            <>
              {summary && summary !== text(record.object) ? (
                <InfoCard title="Resumo" icon={<FileText className="size-4 text-[#2563eb]" />}>
                  <p className="text-sm leading-6">{summary}</p>
                </InfoCard>
              ) : null}
              <InfoCard title="Informação principal" icon={<Landmark className="size-4 text-[#2563eb]" />}>
                <FieldGrid fields={byId.identificacao?.fields ?? []} />
                {prior ? (
                  <p className="mt-3 rounded-xl bg-[#eff6ff] px-3 py-2 text-sm text-[#1d4ed8]">
                    Anúncio anterior: {prior.href ? <a href={prior.href} className="underline" target="_blank" rel="noreferrer">{prior.value}</a> : prior.value}
                  </p>
                ) : null}
              </InfoCard>
              <div className="grid gap-4 lg:grid-cols-2">
                <InfoCard title="Entidades e NIFs" icon={<Building2 className="size-4 text-[#2563eb]" />}>
                  <FieldGrid fields={byId.entidades?.fields ?? []} linkNifs />
                  {location ? <div className="mt-3"><LocationMap location={location} /></div> : null}
                </InfoCard>
                <InfoCard title="Valores e prazos" icon={<Wallet className="size-4 text-[#2563eb]" />}>
                  <FieldGrid fields={byId.valores?.fields ?? []} />
                </InfoCard>
                <InfoCard title="Objeto e descrição" icon={<FileText className="size-4 text-[#2563eb]" />}>
                  <FieldGrid fields={byId.objeto?.fields ?? []} />
                </InfoCard>
                <InfoCard title="Valores base" icon={<Wallet className="size-4 text-[#2563eb]" />}>
                  <FieldGrid fields={(byId.valores?.fields ?? []).filter((field) => /preço|valor|base/i.test(field.label))} />
                </InfoCard>
                <InfoCard title="Classificação CPV" icon={<Scale className="size-4 text-[#2563eb]" />}>
                  <FieldGrid fields={byId.cpv?.fields ?? []} />
                </InfoCard>
                <InfoCard title="Fundamentação, regime e critérios" icon={<Scale className="size-4 text-[#2563eb]" />}>
                  <FieldGrid fields={byId.regime?.fields ?? []} />
                </InfoCard>
              </div>
              <InfoCard title="Documentos e ligações externas" icon={<FileText className="size-4 text-[#2563eb]" />}>
                <FieldGrid fields={byId.documentos?.fields ?? []} />
              </InfoCard>
              {(byId.outros?.fields.length ?? 0) > 0 ? (
                <details className="rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <summary className="cursor-pointer text-sm font-semibold text-[#0f172a]">Outros campos</summary>
                  <div className="mt-3"><FieldGrid fields={byId.outros?.fields ?? []} /></div>
                </details>
              ) : null}
              {text(record.deadline) ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e2e8f0] bg-white px-4 py-3 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <p className="flex items-center gap-2 text-sm font-medium text-[#0f172a]">
                    <CalendarDays className="size-4 text-[#2563eb]" />
                    Adicionar ao calendário (.ics)
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-full"
                    onClick={() => downloadDeadlineIcs({
                      uid: id || announcement || title,
                      title,
                      reference: announcement,
                      authority: entity,
                      deadline: text(record.deadline),
                      deadlineTime: text(record.deadline_time ?? record.deadlineTime) || null,
                    })}
                  >
                    Transferir ficheiro
                  </Button>
                </div>
              ) : null}
              {id ? <TenderInsightsCard tenderId={id} /> : null}
              <RelatedContracts announcementNumber={announcement} />
            </>
          ) : null}

          {tab === "detalhes" ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {sections.map((section) => (
                <InfoCard key={section.id} title={section.title} icon={<FileText className="size-4 text-[#2563eb]" />} wide={section.wide}>
                  <FieldGrid fields={section.fields} linkNifs={section.id === "entidades"} />
                </InfoCard>
              ))}
            </div>
          ) : null}

          {tab === "documentos" ? (
            <>
              <InfoCard title="Documentos e ligações externas" icon={<FileText className="size-4 text-[#2563eb]" />}>
                <FieldGrid fields={byId.documentos?.fields ?? []} />
              </InfoCard>
              <InfoCard title="Ficheiros carregados" icon={<FileText className="size-4 text-[#2563eb]" />}>
                {uploads.length === 0 ? (
                  <p className="text-sm text-[#64748b]">Ainda não há PDFs carregados neste concurso. Use o Assistente IA para anexar o caderno de encargos.</p>
                ) : (
                  <ul className="flex flex-col gap-2 text-sm">
                    {uploads.map((document) => (
                      <li key={document.id}>{document.filename} · {document.pageCount != null ? `${document.pageCount} pág. · ` : ""}{document.charCount} caracteres</li>
                    ))}
                  </ul>
                )}
              </InfoCard>
            </>
          ) : null}

          {tab === "propostas" ? (
            <InfoCard title="Propostas e notas" icon={<FileText className="size-4 text-[#2563eb]" />}>
              {proposals.length === 0 ? (
                <p className="text-sm text-[#64748b]">Ainda não há propostas desta empresa para este concurso.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {proposals.map((proposal) => (
                    <li key={proposal.id}>
                      <Link href={proposalPath(proposal.id)} className="text-sm text-[#2563eb] hover:underline">{proposal.title}</Link>
                      <span className="ml-2 text-xs text-[#64748b]">{PROPOSAL_STATUS_LABEL[proposal.status as ProposalStatus] ?? proposal.status}</span>
                    </li>
                  ))}
                </ul>
              )}
            </InfoCard>
          ) : null}
        </div>
      </div>

      {id && assistantOpen ? (
        <aside className="hidden w-[350px] shrink-0 overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] xl:block xl:sticky xl:top-20 xl:h-[calc(100vh-6.5rem)]">
          <ContextChatDrawer scope="tender" id={id} layout="docked" onCollapse={() => setAssistantOpen(false)} />
        </aside>
      ) : null}
      {id && !assistantOpen ? (
        <button type="button" className="fixed right-4 bottom-4 z-40 hidden rounded-full bg-[#2563eb] px-4 py-2 text-sm text-white xl:inline-flex" onClick={() => setAssistantOpen(true)}>
          Assistente IA
        </button>
      ) : null}
      {id && assistantOpen ? (
        <div className="xl:hidden">
          <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setAssistantOpen(false)}>
            <div className="h-full w-full max-w-md bg-white" onClick={(event) => event.stopPropagation()}>
              <ContextChatDrawer scope="tender" id={id} layout="docked" onCollapse={() => setAssistantOpen(false)} />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function InfoCard({ title, icon, children, wide }: { title: string; icon: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <section className={`rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${wide ? "lg:col-span-2" : ""}`}>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#0f172a]">{icon}{title}</h2>
      {children}
    </section>
  )
}

function FieldGrid({ fields, linkNifs }: { fields: DetailField[]; linkNifs?: boolean }) {
  if (fields.length === 0) return <p className="text-sm text-[#64748b]">Sem dados neste bloco.</p>
  return (
    <dl className="grid gap-3 sm:grid-cols-2">
      {fields.map((field) => {
        const wide = field.value.length > 140 || field.value.includes("\n")
        return (
          <div key={`${field.label}-${field.value}`} className={wide ? "sm:col-span-2" : ""}>
            <dt className="text-xs text-[#64748b]">{field.label}</dt>
            <dd className="mt-0.5 text-sm leading-6 whitespace-pre-line text-[#0f172a]">
              <FieldValue field={field} linkNifs={Boolean(linkNifs)} />
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

function FieldValue({ field, linkNifs }: { field: DetailField; linkNifs: boolean }) {
  if (field.href) {
    return (
      <a href={field.href} target="_blank" rel="noopener noreferrer" className="text-[#2563eb] hover:underline">
        {externalLinkLabel(field.label, field.value, field.href)}
      </a>
    )
  }
  if (!linkNifs) return field.value
  const parts = field.value.split(/(\b\d{9}\b)/g)
  return (
    <>
      {parts.map((part, index) => /^\d{9}$/.test(part) ? (
        <Link key={`${part}-${index}`} href={companyPath(part)} className="text-[#2563eb] hover:underline">{part}</Link>
      ) : <span key={`${part}-${index}`}>{part}</span>)}
    </>
  )
}
