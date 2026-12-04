import { INBOX } from "@/mock/alerts"
import { QUALIFICATIONS } from "@/mock/company"
import {
  PACK_DOCUMENT_IDS,
  SUBCONTRACTORS,
  VAULT_DOCUMENTS,
} from "@/mock/documents"
import { getCategory, getSubcategory, REFERENCE_DATE } from "@/mock/taxonomy"
import type {
  AlertRule,
  DocTone,
  ReminderPrefs,
  SubDocument,
  Tender,
  TenderStatus,
  VaultDocument,
} from "@/lib/types"
import { daysUntil } from "@/lib/format"

export type TenderFilters = {
  q: string
  categoryId: string
  subcategoryId: string
  distrito: string
  contractType: string
  procedure: string
  minClass: string
  minValue: string
  maxValue: string
  deadlineUntil: string
  cpv: string
  status: string
  coveredOnly: boolean
  sort: string
}

export const DEFAULT_FILTERS: TenderFilters = {
  q: "",
  categoryId: "todas",
  subcategoryId: "todas",
  distrito: "todos",
  contractType: "todos",
  procedure: "todos",
  minClass: "todas",
  minValue: "",
  maxValue: "",
  deadlineUntil: "",
  cpv: "",
  status: "abertos",
  coveredOnly: false,
  sort: "prazo",
}

export function tenderStatus(
  tender: Tender,
  today = REFERENCE_DATE,
): TenderStatus {
  if (!tender.deadline) return "aberto"
  if (tender.deadline < today) return "encerrado"
  if (daysUntil(tender.deadline, today) <= 7) return "a-encerrar"
  return "aberto"
}

export function habilitacao(subcategoryId: string, classe: number) {
  const subcategory = getSubcategory(subcategoryId)
  const category = getCategory(subcategory.categoryId)
  return {
    category,
    subcategory,
    short: `${category.ordinal} cat., ${subcategory.ordinal} sub., classe ${classe}`,
    long: `${category.ordinal} categoria, ${subcategory.ordinal} subcategoria, classe ${classe}`,
  }
}

export function coverageFor(tender: Tender) {
  const held = QUALIFICATIONS.find(
    (item) => item.subcategoryId === tender.subcategoryId,
  )
  const label = habilitacao(tender.subcategoryId, tender.alvaraClass)
  if (!held) {
    return {
      ok: false,
      reason: `O alvará não inclui a ${label.long} (${label.subcategory.name}).`,
    }
  }
  if (held.classe < tender.alvaraClass) {
    return {
      ok: false,
      reason: `A ${label.subcategory.name} está na classe ${held.classe} e o concurso pede classe ${tender.alvaraClass}.`,
    }
  }
  return {
    ok: true,
    reason: `Coberto pela classe ${held.classe} em ${label.subcategory.name}.`,
  }
}

export function filterTenders(filters: TenderFilters, source: Tender[] = []) {
  const query = filters.q.trim().toLowerCase()
  const minValue = filters.minValue ? Number(filters.minValue) : null
  const maxValue = filters.maxValue ? Number(filters.maxValue) : null
  const minClass = filters.minClass === "todas" ? null : Number(filters.minClass)

  const filtered = source.filter((tender) => {
    const status = tenderStatus(tender)
    if (filters.status === "abertos" && status === "encerrado") return false
    if (filters.status === "a-encerrar" && status !== "a-encerrar") return false
    if (filters.status === "encerrados" && status !== "encerrado") return false
    if (filters.categoryId !== "todas") {
      const subcategory = getSubcategory(tender.subcategoryId)
      if (subcategory.categoryId !== filters.categoryId) return false
    }
    if (
      filters.subcategoryId !== "todas" &&
      tender.subcategoryId !== filters.subcategoryId
    ) {
      return false
    }
    if (filters.distrito !== "todos" && tender.distrito !== filters.distrito) {
      return false
    }
    if (
      filters.contractType !== "todos" &&
      tender.contractType !== filters.contractType
    ) {
      return false
    }
    if (filters.procedure !== "todos" && tender.procedure !== filters.procedure) {
      return false
    }
    if (minClass != null && tender.alvaraClass < minClass) return false
    if (minValue != null && !Number.isNaN(minValue) && tender.estimatedValue < minValue) {
      return false
    }
    if (maxValue != null && !Number.isNaN(maxValue) && tender.estimatedValue > maxValue) {
      return false
    }
    if (filters.deadlineUntil && tender.deadline > filters.deadlineUntil) return false
    if (filters.cpv.trim()) {
      const digits = filters.cpv.replace(/\D/g, "")
      const prefix = digits.length > 8 ? digits.slice(0, 8) : digits
      const stem = tender.cpv.replace(/\D/g, "")
      if (prefix.length >= 2 && !stem.startsWith(prefix)) return false
    }
    if (filters.coveredOnly && !coverageFor(tender).ok) return false
    if (!query) return true
    const haystack = [
      tender.title,
      tender.entity,
      tender.reference,
      tender.procedureCode,
      tender.cpv,
      tender.cpvLabel,
      tender.distrito,
      tender.concelho,
    ]
      .join(" ")
      .toLowerCase()
    return haystack.includes(query)
  })

  const sorted = [...filtered]
  sorted.sort((a, b) => {
    if (filters.sort === "valor-desc") return b.estimatedValue - a.estimatedValue
    if (filters.sort === "valor-asc") return a.estimatedValue - b.estimatedValue
    if (filters.sort === "publicacao") return b.publishedAt.localeCompare(a.publishedAt)
    return a.deadline.localeCompare(b.deadline)
  })
  return sorted
}

export function ruleMatches(rule: AlertRule, tender: Tender) {
  if (!rule.active) return false
  if (tenderStatus(tender) === "encerrado") return false
  if (!rule.subcategoryIds.includes(tender.subcategoryId)) return false
  if (tender.alvaraClass < rule.minClass || tender.alvaraClass > rule.maxClass) {
    return false
  }
  if (!rule.distritos.includes(tender.distrito)) return false
  if (tender.estimatedValue < rule.minValue) return false
  return true
}

export function matchesForRule(rule: AlertRule, source: Tender[] = []) {
  return source.filter((tender) => ruleMatches(rule, tender))
}

export function documentTone(
  doc: { expiresAt: string | null; indefinite?: boolean; missing?: boolean },
  requested = false,
): DocTone {
  if (requested) return "pedido"
  if (doc.missing) return "em-falta"
  if (doc.indefinite || !doc.expiresAt) return "valido"
  const days = daysUntil(doc.expiresAt)
  if (days < 0) return "expirado"
  if (days <= 30) return "a-expirar"
  return "valido"
}

export function vaultWithTone() {
  return VAULT_DOCUMENTS.map((document) => ({
    document,
    tone: documentTone(document),
  }))
}

export function subDocumentTone(
  document: SubDocument,
  requests: Record<string, "pedido">,
) {
  return documentTone(document, requests[document.id] === "pedido")
}

export function reminderBucket(days: number, prefs: ReminderPrefs) {
  if (days < 0) return null
  if (days <= 1 && prefs.hours24) return "24 horas"
  if (days <= 3 && prefs.hours72) return "72 horas"
  if (days <= 7 && prefs.days7) return "7 dias"
  if (days <= 14 && prefs.days14) return "14 dias"
  return null
}

export function deadlineReminders(prefs: ReminderPrefs, source: Tender[] = []) {
  return source
    .map((tender) => ({
      tender,
      days: daysUntil(tender.deadline),
      bucket: reminderBucket(daysUntil(tender.deadline), prefs),
    }))
    .filter((item) => item.bucket && tenderStatus(item.tender) !== "encerrado")
    .sort((a, b) => a.days - b.days)
}

export function openCoveredTenders(source: Tender[] = []) {
  return source.filter(
    (tender) => tenderStatus(tender) !== "encerrado" && coverageFor(tender).ok,
  )
}

export function upcomingDeadlines(withinDays = 14, source: Tender[] = []) {
  return source
    .filter((tender) => {
      const days = daysUntil(tender.deadline)
      return days >= 0 && days <= withinDays
    })
    .sort((a, b) => a.deadline.localeCompare(b.deadline))
}

export function expiringDocuments(withinDays = 30) {
  return VAULT_DOCUMENTS.filter((document) => {
    if (!document.expiresAt || document.indefinite) return false
    const days = daysUntil(document.expiresAt)
    return days >= 0 && days <= withinDays
  }).sort((a, b) => (a.expiresAt ?? "").localeCompare(b.expiresAt ?? ""))
}

export function expiredDocuments() {
  return VAULT_DOCUMENTS.filter((document) => {
    if (!document.expiresAt || document.indefinite) return false
    return daysUntil(document.expiresAt) < 0
  })
}

export function unreadCount(readIds: string[]) {
  return INBOX.filter((alert) => !readIds.includes(alert.id)).length
}

export function packDocuments(): VaultDocument[] {
  return PACK_DOCUMENT_IDS.map((id) => {
    const document = VAULT_DOCUMENTS.find((item) => item.id === id)
    if (!document) throw new Error(id)
    return document
  })
}

export function sharePath() {
  return `/partilha/dossie-tejo-norte-2026`
}

export { SUBCONTRACTORS, VAULT_DOCUMENTS, INBOX }
