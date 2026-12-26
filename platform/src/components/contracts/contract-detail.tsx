"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import {
  Bookmark,
  Building2,
  ExternalLink,
  FileText,
  Landmark,
  MapPin,
  Scale,
  Share2,
  Users,
  Wallet,
} from "lucide-react"
import { toast } from "sonner"
import { DetailAssistant, useDetailAssistantOpen } from "@/components/assistant/assistant-launcher"
import { Button } from "@/components/ui/button"
import { buildDetail, externalLinkLabel, type DetailField, type DetailSection } from "@/lib/record-details"
import { LocationMap, readLocation } from "@/components/records/location-map"
import { BackLink } from "@/components/shell/back-link"
import { companyPath, tenderPath } from "@/lib/paths"
import { apiBaseUrl, fetchFollows, followEntity, unfollowEntity } from "@/lib/remote-api"
import { readToken } from "@/lib/session"
import { readSourceDocuments, SourceDocumentsPanel, type SourceDocument } from "@/components/records/source-documents"

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : value == null ? "" : String(value).trim()
}

function sectionsOf(record: Record<string, unknown>) {
  const incoming = record.sections
  if (Array.isArray(incoming) && incoming.length > 0 && incoming.every(isSection)) {
    return incoming as DetailSection[]
  }
  return buildDetail(record, "contract").sections
}

function isSection(value: unknown): value is DetailSection {
  if (!value || typeof value !== "object") return false
  const section = value as DetailSection
  return typeof section.title === "string" && Array.isArray(section.fields)
}

function fieldByLabel(sections: DetailSection[], labels: string[]) {
  const wanted = new Set(labels.map((label) => label.toLowerCase()))
  return sections.flatMap((section) => section.fields).find((field) => wanted.has(field.label.toLowerCase()))
}

function discountField(record: Record<string, unknown>): DetailField | null {
  const base = Number(record.basePrice ?? record.base_price)
  const price = Number(record.price)
  if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(price)) return null
  const percent = ((base - price) / base) * 100
  const formatted = `${percent.toFixed(1).replace(".", ",")} %`
  return {
    label: percent >= 0 ? "Desconto face ao preço base" : "Desvio face ao preço base",
    value: formatted,
  }
}

const DATE_LABELS = ["Data de celebração", "Data de publicação", "Data de fecho do contrato", "Data da decisão de adjudicação"]
const PRICE_LABELS = /preço|valor|prazo de execução|desconto|desvio/i

const TABS = [
  { id: "resumo", label: "Resumo", icon: Landmark },
  { id: "detalhes", label: "Detalhes", icon: FileText },
  { id: "entidades", label: "Entidades", icon: Users },
  { id: "documentos", label: "Documentos", icon: FileText },
] as const

export function ContractDetail({ record }: { record: Record<string, unknown> }) {
  const sections = sectionsOf(record)
  const title = text(record.object) || text(record.externalId) || "Contrato"
  const entity = text(record.authorityName ?? record.authority_name)
  const nif = text(record.authorityNif ?? record.authority_nif)
  const contractType = fieldByLabel(sections, ["Tipo de contrato"])?.value
    || (Array.isArray(record.contractTypes) ? text(record.contractTypes[0]) : "")
  const procedure = fieldByLabel(sections, ["Procedimento"])?.value || text(record.procedureType)
  const announcement = text(record.announcementNumber ?? record.announcement_number)
  const externalId = text(record.externalId ?? record.external_id)
  const baseUrl = text(record.baseUrl) || (externalId ? `https://www.base.gov.pt/Base4/pt/detalhe/?type=contratos&id=${encodeURIComponent(externalId)}` : "")
  const linkedTenderId = text(record.linkedTenderId)
  const linkedTenderTitle = text(record.linkedTenderTitle)
  const id = text(record.id) || externalId
  const location = readLocation(record.location)
  const winners = Array.isArray(record.winners)
    ? (record.winners as { name?: string | null; nif?: string | null }[])
    : []
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("resumo")
  const [assistantOpen, setAssistantOpen] = useDetailAssistantOpen()
  const [saved, setSaved] = useState(false)
  const [uploads, setUploads] = useState<{ id: string; filename: string; pageCount: number | null; charCount: number }[]>([])
  const [sourceDocuments, setSourceDocuments] = useState<SourceDocument[]>(() => readSourceDocuments(record.sourceDocuments))

  const byId = useMemo(() => Object.fromEntries(sections.map((section) => [section.id, section])), [sections])
  const discount = discountField(record)

  const principal = useMemo(() => {
    const fields: DetailField[] = [...(byId.identificacao?.fields ?? [])]
    for (const label of DATE_LABELS) {
      const field = fieldByLabel(sections, [label])
      if (field && !fields.some((item) => item.label === field.label)) fields.push(field)
    }
    if (externalId && !fields.some((field) => field.value === externalId || field.label === "ID BASE")) {
      fields.push({ label: "ID BASE", value: externalId })
    }
    if (announcement) {
      fields.push({
        label: "Anúncio associado",
        value: linkedTenderTitle ? `${announcement} · ${linkedTenderTitle}` : announcement,
        href: linkedTenderId ? tenderPath(linkedTenderId) : undefined,
      })
    }
    return fields
  }, [announcement, byId.identificacao?.fields, externalId, linkedTenderId, linkedTenderTitle, sections])

  const valores = useMemo(() => {
    const fields = [
      ...(byId.valores?.fields ?? []).filter((field) => PRICE_LABELS.test(field.label) || /prazo de execução/i.test(field.label)),
      ...(byId.execucao?.fields ?? []),
    ]
    if (discount && !fields.some((field) => field.label === discount.label)) {
      const index = fields.findIndex((field) => /preço contratual/i.test(field.label))
      fields.splice(index >= 0 ? index + 1 : fields.length, 0, discount)
    }
    return fields
  }, [byId.execucao?.fields, byId.valores?.fields, discount])

  useEffect(() => {
    if (!nif) return
    fetchFollows()
      .then((body) => setSaved(body.data.some((item) => item.nif === nif)))
      .catch(() => setSaved(false))
  }, [nif])

  useEffect(() => {
    if (!id) return
    const token = readToken()
    fetch(`${apiBaseUrl()}/api/v1/contracts/${encodeURIComponent(id)}/chat`, {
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
      toast.error("Este contrato não tem NIF da entidade para guardar.")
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
    <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-start">
      <div className="min-w-0 flex-1">
        <BackLink fallback="/contratos" className="text-sm text-[#2563eb] hover:underline">
          ← Voltar aos contratos
        </BackLink>

        <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {contractType || procedure ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eff6ff] px-2.5 py-1 text-xs font-medium text-[#1d4ed8]">
                <span className="size-1.5 rounded-full bg-current" />
                {contractType || procedure}
              </span>
            ) : null}
            <h1 className="mt-2 text-[22px] leading-7 font-semibold tracking-tight text-[#0f172a] md:text-2xl">{title}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#64748b]">
              <Building2 className="size-4" />
              {nif ? (
                <Link href={companyPath(nif)} className="text-[#2563eb] hover:underline">{entity || "Entidade por indicar"}</Link>
              ) : (
                <span>{entity || "Entidade por indicar"}</span>
              )}
              {nif ? <span>| NIF {nif}</span> : null}
              {winners.map((winner) => (
                winner.nif ? (
                  <Link key={winner.nif} href={companyPath(winner.nif)} className="rounded-full bg-[#f1f5f9] px-2 py-0.5 text-xs text-[#2563eb] hover:underline">
                    {winner.name || winner.nif}
                  </Link>
                ) : winner.name ? (
                  <span key={winner.name} className="rounded-full bg-[#f1f5f9] px-2 py-0.5 text-xs">{winner.name}</span>
                ) : null
              ))}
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
            {baseUrl ? (
              <a href={baseUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#e2e8f0] px-3 text-sm font-medium text-[#0f172a]">
                <ExternalLink className="size-4" />
                Ver no BASE
              </a>
            ) : null}
          </div>
        </div>

        <div className="mt-5 flex gap-1 overflow-x-auto border-b border-[#e2e8f0]">
          {TABS.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm ${tab === item.id ? "border-[#2563eb] font-medium text-[#2563eb]" : "border-transparent text-[#64748b]"}`}
              >
                <Icon className="size-4" />
                {item.label}
              </button>
            )
          })}
        </div>

        <div className="mt-4 flex flex-col gap-4">
          {tab === "resumo" ? (
            <>
              <InfoCard title="Informação principal" icon={<Landmark className="size-4 text-[#2563eb]" />}>
                <FieldGrid fields={principal} />
              </InfoCard>
              <div className="grid gap-4 lg:grid-cols-2">
                <InfoCard title="Entidades e NIFs" icon={<Building2 className="size-4 text-[#2563eb]" />}>
                  <FieldGrid fields={byId.entidades?.fields ?? []} linkNifs />
                  {location ? <div className="mt-3"><LocationMap location={location} /></div> : null}
                </InfoCard>
                <InfoCard title="Valores e prazos" icon={<Wallet className="size-4 text-[#2563eb]" />}>
                  <FieldGrid fields={valores} />
                </InfoCard>
                <InfoCard title="Objeto e descrição" icon={<FileText className="size-4 text-[#2563eb]" />}>
                  <FieldGrid fields={byId.objeto?.fields ?? []} />
                </InfoCard>
                <InfoCard title="Classificação CPV" icon={<Scale className="size-4 text-[#2563eb]" />}>
                  <FieldGrid fields={byId.cpv?.fields ?? []} />
                </InfoCard>
                <InfoCard title="Fundamentação e regime" icon={<Scale className="size-4 text-[#2563eb]" />}>
                  <FieldGrid fields={byId.regime?.fields ?? []} />
                </InfoCard>
                <InfoCard title="Documentos e ligações externas" icon={<FileText className="size-4 text-[#2563eb]" />}>
                  <DocumentLinks fields={byId.documentos?.fields ?? []} announcement={announcement} linkedTenderId={linkedTenderId} linkedTenderTitle={linkedTenderTitle} />
                  {id ? <SourceDocumentsPanel scope="contract" id={id} documents={sourceDocuments} onChange={setSourceDocuments} /> : null}
                </InfoCard>
              </div>
              {(byId.outros?.fields.length ?? 0) > 0 ? (
                <details className="rounded-2xl border border-[#e2e8f0] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
                  <summary className="cursor-pointer text-sm font-semibold text-[#0f172a]">Outros campos</summary>
                  <div className="mt-3"><FieldGrid fields={byId.outros?.fields ?? []} /></div>
                </details>
              ) : null}
            </>
          ) : null}

          {tab === "detalhes" ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {sections.map((section) => (
                <InfoCard key={section.id} title={section.title} icon={<FileText className="size-4 text-[#2563eb]" />} wide={section.wide}>
                  <FieldGrid fields={section.fields} linkNifs={section.id === "entidades"} />
                </InfoCard>
              ))}
              {discount ? (
                <InfoCard title="Desvio face ao preço base" icon={<Wallet className="size-4 text-[#2563eb]" />}>
                  <FieldGrid fields={[discount]} />
                </InfoCard>
              ) : null}
            </div>
          ) : null}

          {tab === "entidades" ? (
            <InfoCard title="Entidades e NIFs" icon={<Building2 className="size-4 text-[#2563eb]" />}>
              <FieldGrid fields={byId.entidades?.fields ?? []} linkNifs />
              {winners.length > 0 ? (
                <ul className="mt-3 flex flex-col gap-2">
                  {winners.map((winner) => (
                    <li key={`${winner.nif ?? ""}-${winner.name ?? ""}`} className="text-sm">
                      {winner.nif ? (
                        <Link href={companyPath(winner.nif)} className="text-[#2563eb] hover:underline">
                          {winner.name || "Adjudicatário"} · NIF {winner.nif}
                        </Link>
                      ) : (
                        <span>{winner.name}</span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : null}
              {location ? (
                <div className="mt-3">
                  <p className="mb-2 flex items-center gap-2 text-sm text-[#64748b]"><MapPin className="size-4" />{location.label}</p>
                  <LocationMap location={location} />
                </div>
              ) : null}
            </InfoCard>
          ) : null}

          {tab === "documentos" ? (
            <>
              <InfoCard title="Documentos e ligações externas" icon={<FileText className="size-4 text-[#2563eb]" />}>
                <DocumentLinks fields={byId.documentos?.fields ?? []} announcement={announcement} linkedTenderId={linkedTenderId} linkedTenderTitle={linkedTenderTitle} />
                {id ? <SourceDocumentsPanel scope="contract" id={id} documents={sourceDocuments} onChange={setSourceDocuments} /> : null}
              </InfoCard>
              <InfoCard title="Ficheiros carregados" icon={<FileText className="size-4 text-[#2563eb]" />}>
                {uploads.length === 0 ? (
                  <p className="text-sm text-[#64748b]">Ainda não há PDFs carregados neste contrato. Use o Assistente IA para anexar um ficheiro.</p>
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
        </div>
      </div>

      {id ? <DetailAssistant scope="contract" id={id} open={assistantOpen} onOpenChange={setAssistantOpen} /> : null}
    </div>
  )
}

function DocumentLinks({
  fields,
  announcement,
  linkedTenderId,
  linkedTenderTitle,
}: {
  fields: DetailField[]
  announcement: string
  linkedTenderId: string
  linkedTenderTitle: string
}) {
  const extra: DetailField[] = []
  if (linkedTenderId) {
    extra.push({
      label: "Anúncio associado",
      value: linkedTenderTitle || announcement || "Abrir concurso",
      href: tenderPath(linkedTenderId),
    })
  } else if (announcement) {
    extra.push({ label: "Anúncio associado", value: announcement })
  }
  return <FieldGrid fields={[...fields, ...extra]} />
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
  if (field.href?.startsWith("/")) {
    return <Link href={field.href} className="text-[#2563eb] hover:underline">{field.value}</Link>
  }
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
