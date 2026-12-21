import { ALVARA_CLASSES } from "@/mock/taxonomy"

export function todayIso() {
  return new Date().toISOString().slice(0, 10)
}

export function parseIsoDate(iso: string) {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number)
  return Date.UTC(year, month - 1, day)
}

export function daysUntil(iso: string, from = todayIso()) {
  return Math.round((parseIsoDate(iso) - parseIsoDate(from)) / 86_400_000)
}

export function formatEUR(value: number) {
  return new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(value)
}

export function formatDate(iso: string) {
  if (!iso) return "—"
  return new Intl.DateTimeFormat("pt-PT", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(parseIsoDate(iso)))
}

export function formatDateShort(iso: string) {
  if (!iso) return "Sem prazo"
  return new Intl.DateTimeFormat("pt-PT", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(parseIsoDate(iso)))
}

export function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("pt-PT", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Lisbon",
  }).format(new Date(iso))
}

export function deadlinePhrase(iso: string) {
  const days = daysUntil(iso)
  if (days < 0) {
    const count = Math.abs(days)
    return count === 1 ? "Encerrou há 1 dia" : `Encerrou há ${count} dias`
  }
  if (days === 0) return "Encerra hoje"
  if (days === 1) return "Encerra amanhã"
  return `Faltam ${days} dias`
}

export function classCeiling(classe: number) {
  const row = ALVARA_CLASSES.find((item) => item.classe === classe)
  if (!row || row.max == null) return "acima de 19 000 000 €"
  return `até ${formatEUR(row.max)}`
}

export function initials(name: string) {
  return name
    .split(" ")
    .filter((part) => part.length > 2)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")
}
