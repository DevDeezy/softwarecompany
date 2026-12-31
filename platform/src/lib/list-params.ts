import { BASE_PATH } from "@/lib/base-path"
import { DEFAULT_FILTERS, type TenderFilters } from "@/lib/queries"

export const TENDER_QUERY_KEYS = [
  "q",
  "cpv",
  "categoria",
  "subcategoria",
  "tipo",
  "procedimento",
  "estado",
  "min",
  "max",
  "prazo",
  "ordem",
  "page",
  "cpvSub",
  "local",
] as const

export const CONTRACT_QUERY_KEYS = [
  "q",
  "cpv",
  "tipo",
  "procedimento",
  "min",
  "max",
  "desde",
  "ate",
  "ordem",
  "page",
  "cpvSub",
  "local",
] as const

export type ContractListQuery = {
  q: string
  cpv: string
  contractType: string
  procedure: string
  minPrice: string
  maxPrice: string
  dateFrom: string
  dateTo: string
  sort: string
  page: number
  includeSubcodes: boolean
  location: string
}

const CONTRACT_SORTS = new Set(["published-desc", "price-desc", "price-asc", "signed-desc"])
const TENDER_SORTS = new Set(["prazo", "valor-desc", "valor-asc", "publicacao"])
const TENDER_STATUSES = new Set(["abertos", "encerrados", "todos"])

export function parseCpvList(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
}

export function normalizeAppHref(input: string) {
  const raw = input.trim()
  const hash = raw.indexOf("#")
  const withoutHash = hash >= 0 ? raw.slice(0, hash) : raw
  const queryAt = withoutHash.indexOf("?")
  let path = queryAt >= 0 ? withoutHash.slice(0, queryAt) : withoutHash
  const search = queryAt >= 0 ? withoutHash.slice(queryAt + 1) : ""
  if (path.startsWith(BASE_PATH)) path = path.slice(BASE_PATH.length) || "/"
  if (!path.startsWith("/")) path = `/${path}`
  if (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1)
  if (path.length > 1) path = `${path}/`
  if (path === "") path = "/"
  const params = new URLSearchParams(search)
  const keys = [...new Set(params.keys())].sort()
  const sorted = new URLSearchParams()
  for (const key of keys) {
    for (const value of params.getAll(key)) {
      if (value !== "") sorted.append(key, value)
    }
  }
  const query = sorted.toString()
  return query ? `${path}?${query}` : path
}

export function pathOfHref(href: string) {
  const normalized = normalizeAppHref(href)
  const queryAt = normalized.indexOf("?")
  return queryAt >= 0 ? normalized.slice(0, queryAt) : normalized
}

function pageFrom(params: URLSearchParams) {
  const page = Number(params.get("page") ?? "1")
  return Number.isInteger(page) && page > 0 ? page : 1
}

function kept(params: URLSearchParams, key: string, fallback: string, allowed?: Set<string>) {
  const value = params.get(key)?.trim() ?? ""
  if (!value) return fallback
  if (allowed && !allowed.has(value)) return fallback
  return value
}

export function readTenderQuery(search: string): { filters: TenderFilters; cpv: string; page: number; includeSubcodes: boolean; location: string } {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search)
  const q = params.get("q")?.trim() ?? ""
  return {
    cpv: params.get("cpv")?.trim() ?? "",
    page: pageFrom(params),
    includeSubcodes: params.get("cpvSub") !== "0",
    location: params.get("local")?.trim() ?? "",
    filters: {
      ...DEFAULT_FILTERS,
      q,
      categoryId: kept(params, "categoria", DEFAULT_FILTERS.categoryId),
      subcategoryId: kept(params, "subcategoria", DEFAULT_FILTERS.subcategoryId),
      contractType: kept(params, "tipo", DEFAULT_FILTERS.contractType),
      procedure: kept(params, "procedimento", DEFAULT_FILTERS.procedure),
      status: kept(params, "estado", DEFAULT_FILTERS.status, TENDER_STATUSES),
      minValue: params.get("min")?.replace(/[^\d]/g, "") ?? "",
      maxValue: params.get("max")?.replace(/[^\d]/g, "") ?? "",
      deadlineUntil: params.get("prazo")?.trim() ?? "",
      sort: kept(params, "ordem", DEFAULT_FILTERS.sort, TENDER_SORTS),
      source: kept(params, "fonte", DEFAULT_FILTERS.source, new Set(["todas", "dre", "dados-gov"])),
    },
  }
}

export function tenderQueryValues(filters: TenderFilters, cpv: string, page: number, includeSubcodes = true, location = ""): Record<string, string> {
  return {
    q: filters.q.trim(),
    cpv: cpv.trim(),
    categoria: filters.categoryId !== "todas" ? filters.categoryId : "",
    subcategoria: filters.subcategoryId !== "todas" ? filters.subcategoryId : "",
    tipo: filters.contractType !== "todos" ? filters.contractType : "",
    procedimento: filters.procedure !== "todos" ? filters.procedure : "",
    estado: filters.status !== "abertos" ? filters.status : "",
    min: filters.minValue.trim(),
    max: filters.maxValue.trim(),
    prazo: filters.deadlineUntil.trim(),
    ordem: filters.sort !== "prazo" ? filters.sort : "",
    fonte: filters.source !== "todas" ? filters.source : "",
    page: page > 1 ? String(page) : "",
    cpvSub: includeSubcodes ? "" : "0",
    local: location.trim(),
  }
}

export function readContractQuery(search: string): ContractListQuery {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search)
  return {
    q: params.get("q")?.trim() ?? "",
    cpv: params.get("cpv")?.trim() ?? "",
    contractType: kept(params, "tipo", "todos"),
    procedure: params.get("procedimento")?.trim() ?? "",
    minPrice: params.get("min")?.replace(/[^\d]/g, "") ?? "",
    maxPrice: params.get("max")?.replace(/[^\d]/g, "") ?? "",
    dateFrom: params.get("desde")?.trim() ?? "",
    dateTo: params.get("ate")?.trim() ?? "",
    sort: kept(params, "ordem", "published-desc", CONTRACT_SORTS),
    page: pageFrom(params),
    includeSubcodes: params.get("cpvSub") !== "0",
    location: params.get("local")?.trim() ?? "",
  }
}

export function contractQueryValues(query: ContractListQuery): Record<string, string> {
  return {
    q: query.q.trim(),
    cpv: query.cpv.trim(),
    tipo: query.contractType !== "todos" ? query.contractType : "",
    procedimento: query.procedure.trim(),
    min: query.minPrice.trim(),
    max: query.maxPrice.trim(),
    desde: query.dateFrom.trim(),
    ate: query.dateTo.trim(),
    ordem: query.sort !== "published-desc" ? query.sort : "",
    page: query.page > 1 ? String(query.page) : "",
    cpvSub: query.includeSubcodes ? "" : "0",
    local: query.location.trim(),
  }
}

export function applyManagedQuery(current: URLSearchParams, keys: readonly string[], values: Record<string, string>) {
  const next = new URLSearchParams(current.toString())
  for (const key of keys) {
    const value = values[key]?.trim() ?? ""
    if (value) next.set(key, value)
    else next.delete(key)
  }
  return next
}
