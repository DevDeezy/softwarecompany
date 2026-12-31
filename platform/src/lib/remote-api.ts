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
  source?: string | null
  sourceUrl: string | null
  pdfUrl: string | null
  baseUrl: string | null
  announcementNumber: string | null
  procedureCode?: string | null
  externalId?: string | null
  drNumber?: string | null
  alvara: { subcategoryId: string; classe: number | null; inferred: boolean }[]
  alvaraFit?: { status: "compativel" | "em-falta" | "sem-exigencia"; label: string; detail: string }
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
  const method = (init.method ?? "GET").toUpperCase()
  let body = init.body
  if ((method === "POST" || method === "PUT" || method === "PATCH") && (body == null || body === "")) {
    body = "{}"
  }
  if (!headers.has("content-type") && body) headers.set("content-type", "application/json")
  const token = readToken()
  if (token) headers.set("authorization", `Bearer ${token}`)
  const response = await fetch(`${apiBaseUrl()}${path}`, { ...init, body, headers })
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
  location?: string
  contractType?: string | null
  procedure?: string | null
  tenderStatus?: string | null
  deadlineTo?: string | null
  alvaraCategory?: string | null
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
  location?: string
  cpv?: string | string[]
  cpvSub?: string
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
  compatibleOnly?: boolean
  source?: string
}

export type TenderPage = {
  data: Tender[]
  total: number
  limit: number
  offset: number
  hasDistricts: boolean
}

function appendQuery(params: URLSearchParams, query: object) {
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== "") params.append(key, String(item))
      }
    } else if (value !== undefined && value !== "") {
      params.set(key, String(value))
    }
  }
}

export async function fetchRemoteTenders(query: TenderQuery = {}): Promise<TenderPage> {
  const params = new URLSearchParams()
  appendQuery(params, query)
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
  location?: unknown
  linkedTenderId?: string | null
  linkedTenderTitle?: string | null
  sections?: { id: string; title: string; fields: { label: string; value: string; href?: string }[]; wide?: boolean }[]
}

export type ContractQuery = {
  q?: string
  authorityNif?: string
  winnerNif?: string
  procedure?: string
  contractType?: string
  announcement?: string
  cpv?: string | string[]
  cpvSub?: string
  minPrice?: string
  maxPrice?: string
  dateFrom?: string
  dateTo?: string
  location?: string
  sort?: "published-desc" | "published-asc" | "price-desc" | "price-asc" | "signed-desc"
  limit?: number
  offset?: number
}

export async function fetchRemoteContracts(query: ContractQuery = {}) {
  const params = new URLSearchParams()
  appendQuery(params, query)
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

export async function fetchRemoteTender(id: string, signal?: AbortSignal) {
  const body = await request<{ tender: RemoteTender & Record<string, unknown> }>(
    `/api/v1/tenders/${id}`,
    { signal },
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
    procedureCode: (body.tender.procedure_code as string | null) ?? null,
    externalId: (body.tender.external_id as string | null) ?? null,
    drNumber: drFromExtra(body.tender.extra),
    alvara: (body.tender.alvara as RemoteTender["alvara"]) ?? [],
  })
}

function drFromExtra(extra: unknown) {
  if (!extra || typeof extra !== "object") return null
  const record = extra as Record<string, unknown>
  for (const key of ["numDR", "drNumber", "nDR", "diario"]) {
    const value = record[key]
    if (typeof value === "string" && value.trim() && !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(value)) return value.trim()
    if (typeof value === "number") return String(value)
  }
  return null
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
    procedureCode: row.procedureCode && !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(row.procedureCode) ? row.procedureCode : "",
    announcementNumber: row.announcementNumber ?? "",
    externalId: row.externalId && !/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(row.externalId) ? row.externalId : "",
    drNumber: row.drNumber ?? "",
    title: row.title,
    object: row.object ?? row.title,
    aiSummary: row.object ?? row.title,
    entity: row.authorityName ?? "Entidade por indicar",
    entityKind: "",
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
    clarificationsUntil: "",
    errorsUntil: "",
    deadline,
    deadlineTime: row.deadlineTime ?? "",
    openingAt: "",
    executionMonths: 0,
    provisionalGuarantee: "",
    definitiveGuarantee: "",
    penalties: "",
    obligations: [],
    platform: row.sourceUrl ?? "BASE",
    source: row.source ?? null,
    sourceUrl: row.sourceUrl,
    pdfUrl: row.pdfUrl,
    baseUrl: row.baseUrl,
    alvaraFit: row.alvaraFit,
  }
}

export type CompanyProfile = {
  name: string
  shortName: string
  nipc: string
  address: string | null
  alvaraNumber: string | null
  cae: string | null
  email: string | null
  phone: string | null
}

export type CompanyMember = {
  id: string
  name: string
  email: string
  role: "admin" | "gestor" | "colaborador"
  jobTitle: string | null
  lastLoginAt: string | null
}

export async function fetchCompany() {
  return request<{
    company: CompanyProfile
    qualifications: { subcategoryId: string; classe: number }[]
    members: CompanyMember[]
    plan: { code: string; name: string; price: string | number | null; seats: number | null; summary: string }
  }>("/api/v1/company")
}

export async function saveCompany(body: {
  name?: string | null
  shortName?: string | null
  nipc?: string | null
  address?: string | null
  alvaraNumber?: string | null
  cae?: string | null
  email?: string | null
  phone?: string | null
}) {
  const payload = Object.fromEntries(Object.entries(body).filter(([, value]) => typeof value === "string" && value.trim() !== ""))
  return request<Awaited<ReturnType<typeof fetchCompany>>>("/api/v1/company", {
    method: "PATCH",
    body: JSON.stringify(payload),
  })
}

export async function addQualification(subcategoryId: string, classe: number) {
  return request<Awaited<ReturnType<typeof fetchCompany>>>("/api/v1/company/qualifications", {
    method: "POST",
    body: JSON.stringify({ subcategoryId, classe }),
  })
}

export async function removeQualification(subcategoryId: string) {
  await request<void>(`/api/v1/company/qualifications/${encodeURIComponent(subcategoryId)}`, { method: "DELETE" })
}

export async function createMember(body: { email: string; name: string; role: string; jobTitle?: string; password: string }) {
  return request<Awaited<ReturnType<typeof fetchCompany>>>("/api/v1/users", {
    method: "POST",
    body: JSON.stringify(body),
  })
}

export type LiveAlert = {
  id: string
  kind: "correspondencia" | "prazo" | "documento"
  title: string
  body: string
  href: string
  at: string
  read: boolean
}

export async function fetchLiveAlerts() {
  return request<{
    data: LiveAlert[]
    unread: number
    rules: {
      id: string
      name: string
      subcategoryIds: string[]
      districts: string[]
      minClass: number
      maxClass: number
      minValue: string | number
      active: boolean
    }[]
  }>("/api/v1/alerts")
}

export async function markAlertsRead(keys: string[]) {
  return request<{ ok: boolean }>("/api/v1/alerts/read", {
    method: "POST",
    body: JSON.stringify({ keys }),
  })
}

export async function saveReminders(reminders: { days14: boolean; days7: boolean; hours72: boolean; hours24: boolean }) {
  return request<{ reminders: typeof reminders }>("/api/v1/reminders", {
    method: "PUT",
    body: JSON.stringify(reminders),
  })
}

export async function saveCompanyRule(rule: {
  id?: string
  name: string
  subcategoryIds: string[]
  minClass: number
  maxClass: number
  districts: string[]
  minValue: number
  active: boolean
}) {
  if (rule.id) {
    await request<{ ok: boolean }>(`/api/v1/company-rules/${rule.id}`, {
      method: "PATCH",
      body: JSON.stringify(rule),
    })
    return rule.id
  }
  const created = await request<{ id: string }>("/api/v1/company-rules", {
    method: "POST",
    body: JSON.stringify(rule),
  })
  return created.id
}

export async function deleteCompanyRule(id: string) {
  await request<void>(`/api/v1/company-rules/${id}`, { method: "DELETE" })
}

export type VaultDocumentRow = {
  id: string
  name: string
  issuer: string | null
  reference: string | null
  group: string
  docType: string
  typeLabel: string
  issuedAt: string | null
  expiresAt: string | null
  indefinite: boolean
  note: string | null
  validity: "valido" | "a-expirar" | "expirado"
  validityLabel: string
}

export async function fetchVaultDocuments() {
  return request<{ data: VaultDocumentRow[] }>("/api/v1/vault/documents")
}

export async function createVaultDocument(body: {
  name: string
  issuer?: string
  reference?: string
  group?: string
  docType?: string
  issuedAt?: string
  expiresAt?: string
  indefinite: boolean
  note?: string
}) {
  return request<{ id: string }>("/api/v1/vault/documents", { method: "POST", body: JSON.stringify(body) })
}

export async function deleteVaultDocument(id: string) {
  await request<void>(`/api/v1/vault/documents/${id}`, { method: "DELETE" })
}

export async function downloadVaultDocument(id: string, filename: string) {
  const token = readToken()
  const response = await fetch(`${apiBaseUrl()}/api/v1/vault/documents/${id}/download`, {
    headers: token ? { authorization: `Bearer ${token}` } : undefined,
  })
  if (!response.ok) throw new ApiError(response.status, "Não foi possível descarregar o documento.")
  const blob = await response.blob()
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export type SubcontractorRow = {
  id: string
  name: string
  nipc: string | null
  specialty: string | null
  contact: string | null
  email: string | null
  documents: { id: string; name: string; expiresAt: string | null; missing: boolean; requestedAt: string | null }[]
}

export async function fetchSubcontractors() {
  return request<{ data: SubcontractorRow[] }>("/api/v1/subcontractors")
}

export async function createSubcontractor(body: { name: string; nipc?: string; specialty?: string; contact?: string; email?: string; documents?: string[] }) {
  return request<{ data: SubcontractorRow[] }>("/api/v1/subcontractors", { method: "POST", body: JSON.stringify(body) })
}

export async function requestSubcontractorDocuments(id: string) {
  return request<{ message: string; data: SubcontractorRow[] }>(`/api/v1/subcontractors/${id}/request`, { method: "POST" })
}

export async function createShareLink() {
  return request<{ token: string }>("/api/v1/share", { method: "POST" })
}

export async function fetchPublicShare(token: string) {
  return request<{
    company: { name: string; nipc: string; address: string | null; alvaraNumber: string | null }
    documents: { name: string; issuer: string | null; reference: string | null; group: string; expiresAt: string | null; indefinite: boolean }[]
  }>(`/api/v1/public/share/${encodeURIComponent(token)}`, {}, { tolerate: true })
}

export async function fetchDashboard() {
  return request<{
    openTenders: number
    soonTenders: number
    activeProposals: number
    expiringDocuments: number
    expiredDocuments: number
    validDocuments: number
    open: { id: string; title: string; entity: string | null; district: string | null; estimatedValue: string | number | null; deadline: string | null }[]
    soon: { id: string; title: string; entity: string | null; deadline: string | null }[]
    documents: { id: string; name: string; issuer: string | null; expiresAt: string | null; indefinite: boolean }[]
    activity: { id: string; title: string; status: string; updatedAt: string; author: string | null }[]
  }>("/api/v1/dashboard")
}

export async function fetchProposals(signal?: AbortSignal) {
  return request<{ data: { id: string; title: string; status: string; position: number; tenderId: string; updatedAt: string; tenderTitle: string | null; tenderDeadline: string | null; tenderDeadlineTime: string | null; tenderEstimatedValue: string | number | null; tenderPriceLabel: string | null }[] }>("/api/v1/proposals", { signal })
}

export async function fetchProposal(id: string, signal?: AbortSignal) {
  return request<{ proposal: {
    id: string
    title: string
    status: "rascunho" | "em-revisao" | "submetida" | "ganha" | "perdida"
    tenderId: string
    updatedAt: string
    versions: { id: string; versionNumber: number; note: string | null; sections: Record<string, string>; createdAt: string; author: string | null }[]
    checklist: { id: string; label: string; done: boolean; custom: boolean }[]
    attachments: { id: string; name: string; docType: string; typeLabel: string; expiresAt: string | null; indefinite: boolean; validity: string; validityLabel: string }[]
  } }>(`/api/v1/proposals/${id}`, { signal })
}

export type ProposalTemplate = {
  id: string
  name: string
  kind: "section" | "proposal"
  sections: Record<string, string>
  createdAt: string
}

export async function fetchProposalTemplates() {
  return request<{ data: ProposalTemplate[] }>("/api/v1/proposal-templates")
}

export async function createProposalTemplate(body: { name: string; kind: "section" | "proposal"; sections: Record<string, string> }) {
  return request<{ template: ProposalTemplate }>("/api/v1/proposal-templates", { method: "POST", body: JSON.stringify(body) })
}

export async function deleteProposalTemplate(id: string) {
  await request<void>(`/api/v1/proposal-templates/${id}`, { method: "DELETE" })
}

export async function attachVaultDocument(proposalId: string, documentId: string) {
  await request<{ ok: boolean }>(`/api/v1/proposals/${proposalId}/attachments`, { method: "POST", body: JSON.stringify({ documentId }) })
}

export async function detachVaultDocument(proposalId: string, documentId: string) {
  await request<void>(`/api/v1/proposals/${proposalId}/attachments/${documentId}`, { method: "DELETE" })
}

export async function saveProposalChecklist(proposalId: string, items: { id: string; label: string; done: boolean; custom: boolean }[]) {
  return request<{ checklist: { id: string; label: string; done: boolean; custom: boolean }[] }>(`/api/v1/proposals/${proposalId}/checklist`, {
    method: "PATCH",
    body: JSON.stringify({ items }),
  })
}

export type SimilarTender = {
  id: string
  title: string
  entityName: string | null
  basePrice: number | null
  cpv: string | null
  publishedAt: string | null
  deadlineAt: string | null
  status: string
  reference: string
  publicReference: string
}

export type TenderInsights = {
  matchedContracts: number
  scope: string | null
  scopeLabel: string
  winners: { name: string; nif: string | null; wins: number; totalValue: number }[]
  averageDiscount: number | null
  discountSample: number
  averageAwardedValue: number | null
  averageExecutionDays: number | null
  durationSample: number
  similarTenders: SimilarTender[]
  similarTenderCount: number
}

export async function fetchTenderInsights(id: string) {
  return request<{ insights: TenderInsights }>(`/api/v1/tenders/${encodeURIComponent(id)}/insights`)
}

export async function generateProposalAi(id: string, body: { mode: "all" | "section" | "new_document"; sectionKey?: string; title?: string; instructions?: string }) {
  return request<{
    sections: Record<string, string>
    snapshotVersion: number
    versionNumber: number
    provider: string | null
    model: string | null
    proposal: { id: string; versions: { id: string; versionNumber: number; note: string | null; sections: Record<string, string>; createdAt: string; author: string | null }[] }
  }>(`/api/v1/proposals/${id}/ai-generate`, { method: "POST", body: JSON.stringify(body) })
}

export async function createProposalApi(body: { tenderId: string; title?: string; sections?: Record<string, string>; note?: string }) {
  return request<{ proposal: { id: string } }>("/api/v1/proposals", { method: "POST", body: JSON.stringify(body) })
}

export type CompanyHit = {
  nif: string
  name: string
  role: "winner" | "buyer" | "both"
  roleLabel: string
  buyerContracts: number
  winnerContracts: number
  contractCount: number
  totalValue: number
  latestDate: string | null
}

export type CompanySummary = CompanyHit & {
  averageValue: number
  firstDate: string | null
  topCpvs: { code: string; label: string; count: number }[]
}

export async function fetchCompanies(query: { q?: string; role?: string; page?: number; limit?: number }, signal?: AbortSignal) {
  const params = new URLSearchParams()
  if (query.q) params.set("q", query.q)
  if (query.role && query.role !== "all") params.set("role", query.role)
  params.set("page", String(query.page ?? 1))
  params.set("limit", String(query.limit ?? 25))
  return request<{ data: CompanyHit[]; total: number; page: number; limit: number }>(`/api/v1/companies?${params}`, { signal })
}

export async function fetchCompanyProfile(
  nif: string,
  query: { partyQ?: string; partyPage?: number; contractQ?: string; contractPage?: number },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams()
  if (query.partyQ) params.set("partyQ", query.partyQ)
  if (query.contractQ) params.set("contractQ", query.contractQ)
  params.set("partyPage", String(query.partyPage ?? 1))
  params.set("contractPage", String(query.contractPage ?? 1))
  params.set("limit", "10")
  return request<{
    company: CompanySummary
    counterparties: { data: { nif: string; name: string; contractCount: number; totalValue: number; latestDate: string | null }[]; total: number; page: number; limit: number }
    contracts: { data: { id: string; object: string | null; value: number | null; date: string | null; cpv: string | null; cpvLabel: string | null; role: string; counterpartyName: string | null; counterpartyNif: string | null }[]; total: number; page: number; limit: number }
  }>(`/api/v1/companies/${encodeURIComponent(nif)}?${params}`, { signal })
}

export async function fetchCompanyCompare(nifA: string, nifB: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ nifA, nifB })
  return request<{
    a: CompanySummary
    b: CompanySummary
    sharedCounterparties: { nif: string; name: string; countA: number; countB: number }[]
    sharedCpvs: { code: string; label: string }[]
    direct: { contracted: boolean; contractCount: number; totalValue: number; latestDate: string | null }
  }>(`/api/v1/companies/compare?${params}`, { signal })
}

export type FollowedEntity = {
  nif: string
  name: string
  createdAt: string
  contractCount: number
  totalValue: number
  latestDate: string | null
  winnerContracts: number
  buyerContracts: number
}

export async function fetchFollows(signal?: AbortSignal) {
  return request<{ data: FollowedEntity[] }>("/api/v1/follows", { signal })
}

export async function followEntity(nif: string) {
  return request<{ follow: { nif: string; name: string } }>("/api/v1/follows", {
    method: "POST",
    body: JSON.stringify({ nif }),
  })
}

export async function unfollowEntity(nif: string) {
  await request<void>(`/api/v1/follows/${encodeURIComponent(nif)}`, { method: "DELETE" })
}

export async function patchProposal(id: string, body: { title?: string; status?: string; position?: number; sections?: Record<string, string>; note?: string }) {
  return request<{ proposal: NonNullable<Awaited<ReturnType<typeof fetchProposal>>["proposal"]> }>(`/api/v1/proposals/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  })
}
