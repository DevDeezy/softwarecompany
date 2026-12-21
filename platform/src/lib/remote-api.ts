import type { Role, Tender } from "@/lib/types"
import { clearSession, readToken, type Account } from "@/lib/session"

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
  pdfUrl: string | null
  baseUrl: string | null
  announcementNumber: string | null
  alvara: { subcategoryId: string; classe: number | null; inferred: boolean }[]
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

type RequestOptions = { tolerate?: boolean }

async function request<T>(path: string, init: RequestInit = {}, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (!headers.has("content-type") && init.body) headers.set("content-type", "application/json")
  const token = readToken()
  if (token) headers.set("authorization", `Bearer ${token}`)
  const response = await fetch(`${apiBaseUrl()}${path}`, { ...init, headers })
  if (response.status === 401 && !options.tolerate) {
    clearSession()
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("portico-unauthorized"))
    }
  }
  if (!response.ok) {
    let message = `API ${response.status} em ${path}`
    try {
      const body = (await response.json()) as { message?: string }
      if (body.message) message = body.message
    } catch {
      // Keep the status message.
    }
    throw new ApiError(response.status, message)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export async function registerAccount(input: {
  email: string
  password: string
  name: string
  companyName: string
}) {
  return request<{ token: string; user: Account }>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify(input),
  }, { tolerate: true })
}

export async function logoutAccount() {
  if (!readToken()) return
  await request<void>("/api/v1/auth/logout", { method: "POST" }, { tolerate: true })
}

export async function loginAccount(email: string, password: string) {
  return request<{ token: string; user: Account }>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  }, { tolerate: true })
}

export async function forgotPassword(email: string) {
  return request<{ message: string }>("/api/v1/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  }, { tolerate: true })
}

export async function resetPassword(token: string, password: string) {
  return request<{ message: string }>("/api/v1/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ token, password }),
  }, { tolerate: true })
}

export type WhatsAppPreferences = {
  whatsappEnabled: boolean
  whatsappPhone: string | null
  configured: boolean
}

export type WhatsAppRule = {
  id: string
  name: string
  keywords: string
  cpvPrefixes: string[]
  minValue: number | null
  maxValue: number | null
  notifyWhatsapp: boolean
  active: boolean
}

export async function fetchAlertPreferences() {
  return request<WhatsAppPreferences>("/api/v1/alerts/preferences")
}

export async function saveAlertPreferences(input: { whatsappEnabled: boolean; whatsappPhone: string }) {
  return request<WhatsAppPreferences>("/api/v1/alerts/preferences", {
    method: "PUT",
    body: JSON.stringify(input),
  })
}

export async function fetchAlertRules() {
  const body = await request<{ data: WhatsAppRule[] }>("/api/v1/alerts/rules")
  return body.data
}

export async function saveAlertRule(input: Omit<WhatsAppRule, "id">) {
  const body = await request<{ rule: WhatsAppRule }>("/api/v1/alerts/rules", {
    method: "POST",
    body: JSON.stringify(input),
  })
  return body.rule
}

export async function toggleAlertRule(id: string, active: boolean) {
  const body = await request<{ rule: WhatsAppRule }>(`/api/v1/alerts/rules/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ active }),
  })
  return body.rule
}

export async function deleteAlertRule(id: string) {
  await request<void>(`/api/v1/alerts/rules/${id}`, { method: "DELETE" })
}

export async function sendWhatsAppTest() {
  return request<{ message: string }>("/api/v1/alerts/test-whatsapp", { method: "POST" })
}

export async function changePassword(currentPassword: string, newPassword: string) {
  return request<{ message: string }>("/api/v1/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword }),
  })
}

export type CpvSuggestion = {
  code: string
  description: string
}

export async function fetchCpvSuggestions(q: string) {
  const params = new URLSearchParams()
  if (q.trim()) params.set("q", q.trim())
  const body = await request<{ data: CpvSuggestion[] }>(`/api/v1/cpv?${params.toString()}`)
  return body.data.slice(0, 20)
}

export type TenderQuery = {
  q?: string
  region?: string
  cpv?: string
  alvaraCategory?: string
  deadlineFrom?: string
  deadlineTo?: string
  contractType?: string
  procedure?: string
  minValue?: string
  maxValue?: string
  status?: "open" | "closed" | "all"
  sort?: "deadline-asc" | "deadline-desc" | "published-desc" | "value-desc" | "value-asc"
  limit?: number
  offset?: number
}

export type TenderPage = {
  data: Tender[]
  total: number
  limit: number
  offset: number
  hasDistricts: boolean
}

export async function fetchRemoteTenders(query: TenderQuery = {}): Promise<TenderPage> {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value))
  }
  if (!params.has("limit")) params.set("limit", "25")
  const body = await request<{
    data: RemoteTender[]
    total: number
    limit: number
    offset: number
    hasDistricts?: boolean
  }>(`/api/v1/tenders?${params.toString()}`)
  return {
    data: body.data.map(toUiTender),
    total: body.total,
    limit: body.limit,
    offset: body.offset,
    hasDistricts: Boolean(body.hasDistricts),
  }
}

export type RemoteContract = {
  id: string
  externalId: string
  object: string | null
  procedureType: string | null
  contractTypes: string[]
  cpvCodes: string[]
  authorityName: string | null
  authorityNif: string | null
  winnerNames: string | null
  winnerNifs: string[]
  price: string | number | null
  basePrice: string | number | null
  signingDate: string | null
  publicationDate: string | null
  executionDays: number | null
  executionPlace: string | null
  announcementNumber: string | null
  sourceUrl: string | null
  baseUrl?: string
  source?: string | null
  cpvLabels?: string[]
  winners?: { name?: string | null; nif?: string | null }[]
  raw?: unknown
  sections?: { id: string; title: string; fields: { label: string; value: string; href?: string }[]; wide?: boolean }[]
}

export type ContractQuery = {
  q?: string
  authorityNif?: string
  winnerNif?: string
  procedure?: string
  contractType?: string
  announcement?: string
  cpv?: string
  minPrice?: string
  maxPrice?: string
  dateFrom?: string
  dateTo?: string
  sort?: "published-desc" | "published-asc" | "price-desc" | "price-asc" | "signed-desc"
  limit?: number
  offset?: number
}

export async function fetchRemoteContracts(query: ContractQuery = {}) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value))
  }
  if (!params.has("limit")) params.set("limit", "25")
  return request<{ data: RemoteContract[]; total: number; limit: number; offset: number }>(
    `/api/v1/contracts?${params.toString()}`,
  )
}

export async function fetchRemoteContract(id: string) {
  const body = await request<{ contract: RemoteContract }>(`/api/v1/contracts/${encodeURIComponent(id)}`)
  return body.contract
}

export async function fetchTenderRecord(id: string) {
  const body = await request<{ tender: Record<string, unknown> }>(
    `/api/v1/tenders/${encodeURIComponent(id)}`,
  )
  return body.tender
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
    pdfUrl: pdfFromTender(body.tender),
    baseUrl: baseFromTender(body.tender),
    announcementNumber: (body.tender.announcement_number as string | null) ?? null,
    alvara: (body.tender.alvara as RemoteTender["alvara"]) ?? [],
  })
}

function extraRecord(tender: Record<string, unknown>) {
  return tender.extra && typeof tender.extra === "object" ? (tender.extra as Record<string, unknown>) : {}
}

function pdfFromTender(tender: Record<string, unknown>) {
  const extra = extraRecord(tender)
  if (typeof extra.pdfUrl === "string" && extra.pdfUrl) return extra.pdfUrl
  const source = typeof tender.source_url === "string" ? tender.source_url : ""
  return source.includes(".pdf") ? source : null
}

function baseFromTender(tender: Record<string, unknown>) {
  const extra = extraRecord(tender)
  const candidates = [extra.baseId, tender.source === "dados-gov" ? tender.external_id : null]
  const id = candidates.map((value) => String(value ?? "").trim()).find((value) => /^\d+$/.test(value))
  return id ? `https://www.base.gov.pt/Base4/pt/detalhe/?type=anuncios&id=${encodeURIComponent(id)}` : null
}

function day(value: string | null, fallback: string) {
  if (!value) return fallback
  return value.slice(0, 10)
}

function toUiTender(row: RemoteTender): Tender {
  const subcategory = row.alvara[0]?.subcategoryId ?? ""
  const classe = row.alvara[0]?.classe ?? 0
  const procedure = (row.procedureType ?? "concurso-publico") as Tender["procedure"]
  const contract = (row.contractTypes[0] ?? "empreitada") as Tender["contractType"]
  const published = day(row.publicationDate, "")
  const deadline = row.deadline ? day(row.deadline, "") : ""
  return {
    id: row.slug ?? row.id,
    reference: row.announcementNumber ?? "",
    procedureCode: row.id,
    title: row.title,
    object: row.object ?? row.title,
    aiSummary: row.object ?? row.title,
    entity: row.authorityName ?? "Entidade adjudicante",
    entityKind: "Entidade pública",
    distrito: row.district ?? "",
    concelho: row.municipality ?? row.district ?? "",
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
    sourceUrl: row.sourceUrl,
    pdfUrl: row.pdfUrl,
    baseUrl: row.baseUrl,
  }
}
