import type { Role, Tender } from "@/lib/types"

export function apiBaseUrl() {
  return process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ?? ""
}

export function isRemoteEnabled() {
  return apiBaseUrl().length > 0
}

export type RemoteUser = {
  id: string
  email: string
  name: string
  role: Role
  jobTitle: string | null
  persona: boolean
  companyId: string
  companyName: string
  plan: string
}

type RemoteTender = {
  id: string
  slug: string | null
  title: string
  object: string | null
  authorityName: string | null
  authorityNif: string | null
  procedureType: string | null
  procedureLabel: string | null
  contractTypes: string[]
  cpvCodes: string[]
  cpvLabels: string[]
  district: string | null
  municipality: string | null
  estimatedValue: string | number | null
  priceLabel: string | null
  publicationDate: string | null
  deadline: string | null
  deadlineTime: string | null
  constructionRelevant: boolean
  sourceUrl: string | null
  announcementNumber: string | null
  alvara: { subcategoryId: string; classe: number | null; inferred: boolean }[]
}

const TOKEN_KEY = "portico.apiToken"

export function storeToken(token: string) {
  if (typeof window === "undefined") return
  window.localStorage.setItem(TOKEN_KEY, token)
}

export function readToken() {
  if (typeof window === "undefined") return null
  return window.localStorage.getItem(TOKEN_KEY)
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (!headers.has("content-type") && init.body) headers.set("content-type", "application/json")
  const token = readToken()
  if (token) headers.set("authorization", `Bearer ${token}`)
  const response = await fetch(`${apiBaseUrl()}${path}`, { ...init, headers })
  if (!response.ok) {
    throw new Error(`API ${response.status} em ${path}`)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export async function fetchRemoteUsers() {
  const body = await request<{ data: RemoteUser[] }>("/api/v1/users")
  return body.data
}

export async function selectProfile(userId: string) {
  return request<{ token: string; user: RemoteUser }>("/api/v1/auth/select-profile", {
    method: "POST",
    body: JSON.stringify({ userId }),
  })
}

export async function fetchRemoteTenders(query: {
  q?: string
  region?: string
  cpv?: string
  alvaraCategory?: string
  deadlineFrom?: string
  deadlineTo?: string
}) {
  const params = new URLSearchParams()
  if (query.q) params.set("q", query.q)
  if (query.region) params.set("region", query.region)
  if (query.cpv) params.set("cpv", query.cpv)
  if (query.alvaraCategory) params.set("alvaraCategory", query.alvaraCategory)
  if (query.deadlineFrom) params.set("deadlineFrom", query.deadlineFrom)
  if (query.deadlineTo) params.set("deadlineTo", query.deadlineTo)
  params.set("limit", "100")
  const body = await request<{ data: RemoteTender[] }>(`/api/v1/tenders?${params.toString()}`)
  return body.data.map(toUiTender)
}

export async function fetchRemoteTender(id: string) {
  const body = await request<{ tender: RemoteTender & Record<string, unknown> }>(
    `/api/v1/tenders/${id}`,
  )
  return toUiTender({
    id: String(body.tender.id),
    slug: (body.tender.slug as string | null) ?? null,
    title: String(body.tender.title ?? body.tender.object ?? ""),
    object: (body.tender.object as string | null) ?? null,
    authorityName: (body.tender.contracting_authority_name as string | null) ?? null,
    authorityNif: (body.tender.contracting_authority_nif as string | null) ?? null,
    procedureType: (body.tender.procedure_type as string | null) ?? null,
    procedureLabel: (body.tender.procedure_label as string | null) ?? null,
    contractTypes: (body.tender.contract_types as string[]) ?? [],
    cpvCodes: (body.tender.cpv_codes as string[]) ?? [],
    cpvLabels: (body.tender.cpv_labels as string[]) ?? [],
    district: (body.tender.district as string | null) ?? null,
    municipality: (body.tender.municipality as string | null) ?? null,
    estimatedValue: body.tender.estimated_value as string | number | null,
    priceLabel: (body.tender.price_label as string | null) ?? null,
    publicationDate: (body.tender.publication_date as string | null) ?? null,
    deadline: (body.tender.deadline as string | null) ?? null,
    deadlineTime: (body.tender.deadline_time as string | null) ?? null,
    constructionRelevant: Boolean(body.tender.construction_relevant),
    sourceUrl: (body.tender.source_url as string | null) ?? null,
    announcementNumber: (body.tender.announcement_number as string | null) ?? null,
    alvara: (body.tender.alvara as RemoteTender["alvara"]) ?? [],
  })
}

function day(value: string | null, fallback: string) {
  if (!value) return fallback
  return value.slice(0, 10)
}

function toUiTender(row: RemoteTender): Tender {
  const subcategory = row.alvara[0]?.subcategoryId ?? "1.1"
  const classe = row.alvara[0]?.classe ?? 1
  const procedure = (row.procedureType ?? "concurso-publico") as Tender["procedure"]
  const contract = (row.contractTypes[0] ?? "empreitada") as Tender["contractType"]
  const published = day(row.publicationDate, "2026-01-01")
  const deadline = day(row.deadline, published)
  return {
    id: row.slug ?? row.id,
    reference: row.announcementNumber ?? row.id,
    procedureCode: row.id,
    title: row.title,
    object: row.object ?? row.title,
    aiSummary: row.object ?? row.title,
    entity: row.authorityName ?? "Entidade adjudicante",
    entityKind: "Entidade pública",
    distrito: row.district ?? "Lisboa",
    concelho: row.municipality ?? row.district ?? "Lisboa",
    cpv: row.cpvCodes[0] ?? "",
    cpvLabel: row.cpvLabels[0] ?? "",
    subcategoryId: subcategory,
    alvaraClass: classe,
    estimatedValue: Number(row.estimatedValue ?? 0),
    priceLabel: row.priceLabel ?? "Preço base",
    contractType: contract,
    procedure,
    publishedAt: published,
    clarificationsUntil: published,
    errorsUntil: published,
    deadline,
    deadlineTime: row.deadlineTime ?? "17:00",
    openingAt: deadline,
    executionMonths: 12,
    provisionalGuarantee: "Ver peças do procedimento",
    definitiveGuarantee: "Ver peças do procedimento",
    penalties: "Ver caderno de encargos",
    obligations: [],
    platform: row.sourceUrl ?? "BASE",
  }
}
